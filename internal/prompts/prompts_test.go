package prompts

import (
	"encoding/xml"
	"io"
	"strings"
	"testing"

	"github.com/AlhasanIQ/planmaxx/internal/planformat"
	"github.com/AlhasanIQ/planmaxx/internal/session"
)

func TestAgentRequestsAreSingleXMLDocumentsWithTaskFirst(t *testing.T) {
	question := SideQuestion("Can </question> escape?", "/repo/<p>.md", "2:3-2:6", "<CLI>", "one\r\ntwo\t & three", planformat.Markdown)
	iteration := SectionIteration(SectionIterationInput{
		Protocol:         `<planmaxx_iteration version="1" revision="rev-2"/>`,
		Format:           planformat.HTML,
		AllowThreadReply: true,
	})
	for _, document := range []string{
		ApprovedHandoff(`<planmaxx_review version="1"/>`, session.Digest{Summary: "Done & approved"}, false, "New <version>"),
		ReviewDigest(`<planmaxx_review version="1"/>`),
		question,
		iteration,
		IsolatedWorkspace(iteration, "/repo/<source>", "/tmp/working & copy", "/tmp/working & copy/project"),
		IsolatedWorkspace("plain text <condition>", "/repo", "/tmp/copy", "/tmp/copy"),
	} {
		assertSingleTaskFirst(t, document)
	}
	for _, want := range []string{
		"&lt;/question&gt;", "file=\"/repo/&lt;p&gt;.md\"", "<selected_text>&lt;CLI&gt;</selected_text>",
		"one&#xD;\ntwo\t &amp; three",
	} {
		if !strings.Contains(question, want) {
			t.Errorf("question omits %q:\n%s", want, question)
		}
	}
	for _, want := range []string{
		"<planmaxx_proposal", "<planmaxx_thread_reply", "target=\"lines\"", "Preserve HTML source and structure",
		"Use judgment from the complete instruction and context", "rev-2",
	} {
		if !strings.Contains(iteration, want) {
			t.Errorf("iteration omits %q:\n%s", want, iteration)
		}
	}
}

func TestReviewIterationInstructionRemainsReadableInStoredProposal(t *testing.T) {
	instruction := ReviewIterationInstruction("Iterate.", []string{"Use Go.", "  "}, []string{"Question: Why?\nAnswer: Simpler."}, "Clarify rollout.")
	for _, want := range []string{"Iterate.", "- Use Go.", "Question: Why?", "Refinement request:", "Clarify rollout."} {
		if !strings.Contains(instruction, want) {
			t.Errorf("proposal instruction omits %q:\n%s", want, instruction)
		}
	}
}

func assertSingleTaskFirst(t *testing.T, document string) {
	t.Helper()
	decoder := xml.NewDecoder(strings.NewReader(document))
	depth, roots := 0, 0
	sawTask := false
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatalf("invalid agent XML: %v\n%s", err, document)
		}
		switch node := token.(type) {
		case xml.StartElement:
			depth++
			if depth == 1 {
				roots++
			}
			if depth == 2 && !sawTask {
				if node.Name.Local != "task" {
					t.Fatalf("first child is %s, want task\n%s", node.Name.Local, document)
				}
				sawTask = true
			}
		case xml.EndElement:
			depth--
		case xml.CharData:
			if depth == 0 && strings.TrimSpace(string(node)) != "" {
				t.Fatalf("stray text outside XML root: %q", node)
			}
		}
	}
	if roots != 1 || !sawTask {
		t.Fatalf("got %d roots, saw task %t\n%s", roots, sawTask, document)
	}
}
