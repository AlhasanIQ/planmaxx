package review

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/AlhasanIQ/planmaxx/internal/planformat"
	"github.com/AlhasanIQ/planmaxx/internal/revisions"
	"github.com/AlhasanIQ/planmaxx/internal/session"
	"github.com/go-git/go-git/v5/plumbing"
)

func TestEditRevisionPersistsDraftAndRelocatesComments(t *testing.T) {
	for _, test := range []struct {
		path     string
		initial  string
		inserted string
	}{
		{"plan.md", "# Plan\n- Keep this\n- Remove this\n", "- Added\n"},
		{"plan.html", "<h1>Plan</h1>\n<p>Keep this</p>\n<p>Remove this</p>\n", "<p>Added</p>\n"},
	} {
		t.Run(test.path, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, test.path)
			if err := os.WriteFile(path, []byte(test.initial), 0o600); err != nil {
				t.Fatal(err)
			}
			format := planformat.Detect(path)
			s := session.NewWithFormat("plan-1", test.initial, format)
			s.AddThread(session.Anchor{StartLine: 2, EndLine: 2}, "Keep")
			s.AddThread(session.Anchor{StartLine: 3, EndLine: 3}, "Detach")
			store, err := revisions.Open(filepath.Join(dir, "revisions.git"))
			if err != nil {
				t.Fatal(err)
			}
			document := NewDocument(path, test.initial)
			autosavePath := filepath.Join(dir, "review.json")
			server := NewServer(s).WithAutosaveDocument(document).WithRevisionStore(store, revisions.PlanID(path))
			if err := server.EnableAutosave(autosavePath); err != nil {
				t.Fatal(err)
			}

			lineEnd := bytes.LastIndexByte([]byte(test.initial[:len(test.initial)-1]), '\n')
			plan := test.inserted + test.initial[:lineEnd] + "\n\n"
			response := serveEditRevision(t, server, "rev-1", plan)
			if response.Code != http.StatusOK {
				t.Fatalf("edit %d %s", response.Code, response.Body.String())
			}
			var revision session.Revision
			if err := json.Unmarshal(response.Body.Bytes(), &revision); err != nil {
				t.Fatal(err)
			}
			if revision.Source != session.RevisionSourceManual || revision.ParentID != "rev-1" || revision.Plan != plan || revision.ID != s.CurrentRevisionID {
				t.Fatalf("unexpected manual revision %+v", revision)
			}
			if got := s.Threads[0]; got.Anchor.StartLine != 3 || got.Anchor.EndLine != 3 || got.RevisionID != revision.ID || got.Lifecycle() != session.ThreadLifecycleActive {
				t.Fatalf("surviving comment was not relocated: %+v", got)
			}
			if got := s.Threads[1].Lifecycle(); got != session.ThreadLifecycleDetached {
				t.Fatalf("removed comment should be detached, got %s", got)
			}
			if persisted, err := store.Read(plumbing.NewHash(s.Revisions[1].CommitID)); err != nil || persisted != plan {
				t.Fatalf("persisted draft %q, error %v", persisted, err)
			}
			if source, err := os.ReadFile(path); err != nil || string(source) != test.initial {
				t.Fatalf("source file %q, error %v", source, err)
			}

			reloaded := NewServer(session.New("ignored", "ignored")).WithAutosaveDocument(document).WithRevisionStore(store, revisions.PlanID(path))
			if err := reloaded.EnableAutosave(autosavePath); err != nil {
				t.Fatal(err)
			}
			if reloaded.session.Plan != plan || reloaded.session.PlanFormat != format {
				t.Fatalf("reloaded plan %q in format %q", reloaded.session.Plan, reloaded.session.PlanFormat)
			}
			if res := serveEditRevision(t, reloaded, "rev-1", test.initial); res.Code != http.StatusConflict {
				t.Fatalf("stale edit %d %s", res.Code, res.Body.String())
			}
			if reloaded.session.Plan != plan || len(reloaded.session.Revisions) != 2 {
				t.Fatal("stale edit changed the draft")
			}
			if res := serveEditRevision(t, reloaded, revision.ID, "\n"+plan); res.Code != http.StatusOK {
				t.Fatalf("second edit %d %s", res.Code, res.Body.String())
			}
			if got := reloaded.session.Threads[0]; got.Anchor.StartLine != 4 || got.RevisionID != reloaded.session.CurrentRevisionID {
				t.Fatalf("comment did not follow the second edit: %+v", got)
			}
		})
	}
}

func TestEditRevisionRejectsUnavailableDraft(t *testing.T) {
	for _, test := range []struct {
		name   string
		plan   string
		status int
		setup  func(*Server)
	}{
		{name: "blank", plan: " \n", status: http.StatusBadRequest},
		{name: "unchanged", plan: "original\n", status: http.StatusBadRequest},
		{name: "completed", plan: "new", status: http.StatusConflict, setup: func(server *Server) {
			server.finished = true
		}},
		{name: "active iteration", plan: "new", status: http.StatusConflict, setup: func(server *Server) {
			server.iterationOperation = &iterationOperation{iterationOperationView: iterationOperationView{Status: iterationOperationRunning}}
		}},
		{name: "pending proposal", plan: "new", status: http.StatusConflict, setup: func(server *Server) {
			server.session.CreateSectionProposal(session.SectionProposalInput{
				Anchor: session.Anchor{StartLine: 1, EndLine: 1}, ProposedSection: "proposed", ProposedPlan: "proposed\n",
			})
		}},
		{name: "storage failure", plan: "new", status: http.StatusInternalServerError, setup: func(server *Server) {
			server.autosavePath = filepath.Join(t.TempDir(), "review.json")
			if err := os.Mkdir(server.autosavePath, 0o700); err != nil {
				t.Fatal(err)
			}
		}},
	} {
		t.Run(test.name, func(t *testing.T) {
			s := session.New("plan-1", "original\n")
			server := NewServer(s)
			if test.setup != nil {
				test.setup(server)
			}
			response := serveEditRevision(t, server, s.CurrentRevisionID, test.plan)
			if response.Code != test.status || s.Plan != "original\n" || len(s.Revisions) != 1 {
				t.Fatalf("rejected edit %d %s, plan %q, %d revisions", response.Code, response.Body.String(), s.Plan, len(s.Revisions))
			}
		})
	}
}

func TestEditRevisionDetectsExternalSourceChange(t *testing.T) {
	path := filepath.Join(t.TempDir(), "plan.md")
	const original = "# Plan\n"
	const external = "# External change\n"
	if err := os.WriteFile(path, []byte(external), 0o600); err != nil {
		t.Fatal(err)
	}
	s := session.New("plan-1", original)
	server := NewServer(s).WithAutosaveDocument(NewDocument(path, original))
	response := serveEditRevision(t, server, s.CurrentRevisionID, "# Manual edit\n")
	if response.Code != http.StatusConflict || s.Plan != external || len(s.Revisions) != 2 || s.Revisions[1].Source != session.RevisionSourceExternal {
		t.Fatalf("external change %d %s, plan %q, revisions %+v", response.Code, response.Body.String(), s.Plan, s.Revisions)
	}
}

func serveEditRevision(t *testing.T, server *Server, revisionID, plan string) *httptest.ResponseRecorder {
	t.Helper()
	data, err := json.Marshal(map[string]string{"revisionId": revisionID, "plan": plan})
	if err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	server.Handler().ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/revisions/edit", bytes.NewReader(data)))
	return response
}
