package handoff

import (
	"encoding/xml"
	"strings"
	"testing"

	"github.com/AlhasanIQ/planmaxx/internal/digest"
	"github.com/AlhasanIQ/planmaxx/internal/planformat"
	"github.com/AlhasanIQ/planmaxx/internal/session"
)

func TestHandoffIncludesExactPlanOnceAndApprovedFeedback(t *testing.T) {
	const plan = "<h1>Plan &amp; release</h1>\r\n\t<!-- <task>fake</task> -->\n"
	s := session.NewWithFormat("plan-1", plan, planformat.HTML)
	s.PlanPath = "/repo/plan.html"
	thread := s.AddThreadWithSelectedText(session.Anchor{StartLine: 1, EndLine: 1}, "Keep the heading.", "<h1>Plan &amp; release</h1>")
	answer := s.AddSideAnswer(thread.ID, "Why keep it?", "It is familiar.")
	s.PromoteSideAnswer(answer.ID)
	s.AddSideAnswer(thread.ID, "Private question", "Private answer")
	approved := digest.DraftFromState(*s)
	approved.Summary = "Approved & ready."
	approved.ReviewerDecisions = append(approved.ReviewerDecisions, "Extra <approved> instruction")
	s.SetDigest(approved)

	output := Format(*s, "Upgrade <version>")
	var document struct {
		XMLName xml.Name `xml:"planmaxx_handoff"`
		Task    string   `xml:"task"`
		Notice  string   `xml:"notice"`
	}
	if err := xml.Unmarshal([]byte(output), &document); err != nil {
		t.Fatal(err)
	}
	if document.Task != "Continue the user's approved plan work." || document.Notice != "Upgrade <version>" {
		t.Fatalf("unexpected handoff metadata: %+v", document)
	}
	for _, once := range []string{"<annotated_plan ", "Keep the heading.", "It is familiar.", "Approved &amp; ready.", "Extra &lt;approved&gt; instruction"} {
		if strings.Count(output, once) != 1 {
			t.Errorf("expected exactly one %q:\n%s", once, output)
		}
	}
	if strings.Contains(output, "Private answer") {
		t.Fatal("unpromoted answer appeared in handoff")
	}
	decoder := xml.NewDecoder(strings.NewReader(output))
	var source strings.Builder
	inPlan := false
	for {
		token, err := decoder.Token()
		if err != nil {
			t.Fatal(err)
		}
		switch value := token.(type) {
		case xml.StartElement:
			if value.Name.Local == "annotated_plan" {
				inPlan = true
			}
		case xml.EndElement:
			if value.Name.Local == "annotated_plan" {
				if source.String() != plan {
					t.Fatalf("decoded plan %q, want %q", source.String(), plan)
				}
				return
			}
		case xml.CharData:
			if inPlan {
				source.Write(value)
			}
		}
	}
}

func TestHandoffWithoutCommentsBlocksUnrequestedExtraPasses(t *testing.T) {
	s := session.New("plan-1", "# Final Plan\n\n```go\nfmt.Println(\"hello\")\n```")
	s.SetDigest(session.Digest{Summary: "Approved without comments."})
	output := Format(*s, "")
	for _, want := range []string{
		"No reviewer comments were submitted.",
		"Continue from the final plan as written",
		"unless the user requests further plan changes.",
		"# Final Plan\n\n```go\nfmt.Println(\"hello\")\n```",
	} {
		if !strings.Contains(output, want) {
			t.Errorf("expected %q in handoff:\n%s", want, output)
		}
	}
	if strings.Contains(output, "````markdown") {
		t.Fatal("handoff added an outer Markdown fence")
	}
}
