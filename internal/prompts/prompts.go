package prompts

import (
	"bytes"
	"embed"
	"fmt"
	"strings"
	"text/template"

	"github.com/AlhasanIQ/planmaxx/internal/planformat"
	"github.com/AlhasanIQ/planmaxx/internal/reviewxml"
	"github.com/AlhasanIQ/planmaxx/internal/session"
)

//go:embed templates/*.gotmpl
var templateFS embed.FS

var promptTemplates = template.Must(template.New("").Funcs(template.FuncMap{
	"text": reviewxml.Text,
	"attr": reviewxml.Attribute,
}).ParseFS(templateFS, "templates/*.gotmpl"))

type SectionIterationInput struct {
	Protocol         string
	Format           planformat.Format
	AllowThreadReply bool
}

func ApprovedHandoff(context string, feedback session.Digest, noReviewItems bool, updateNotice string) string {
	return render("approved_handoff.gotmpl", struct {
		Context       string
		Feedback      session.Digest
		NoReviewItems bool
		UpdateNotice  string
	}{context, feedback, noReviewItems, updateNotice})
}

func ReviewDigest(context string) string {
	return render("review_digest.gotmpl", context)
}

func SideQuestion(question, filePath, reference, selectedText, planExcerpt string, format planformat.Format) string {
	return render("side_question.gotmpl", struct {
		Format  string
		Context string
	}{
		Format: string(planformat.Normalize(format, filePath)),
		Context: reviewxml.SideQuestion(reviewxml.SideQuestionInput{
			Question: question, FilePath: filePath, Reference: reference, SelectedText: selectedText, PlanExcerpt: planExcerpt,
		}),
	})
}

func SectionIteration(input SectionIterationInput) string {
	input.Format = planformat.Normalize(input.Format, "")
	return render("section_iteration.gotmpl", input)
}

// IsolatedWorkspace adds transport-specific execution constraints without
// rewriting plan text that the model must quote exactly in an edit response.
func IsolatedWorkspace(prompt, source, workspace, workingDirectory string) string {
	const taskEnd = "</task>"
	settings := render("workspace.gotmpl", struct {
		Source, Workspace, WorkingDirectory string
	}{source, workspace, workingDirectory})
	if before, after, ok := strings.Cut(prompt, taskEnd); ok && strings.HasPrefix(prompt, "<planmaxx_") {
		return before + taskEnd + "\n" + settings + strings.TrimPrefix(after, "\n")
	}
	return "<planmaxx_agent_request version=\"1\">\n  <task>" + reviewxml.Text(prompt) + taskEnd + "\n" + settings + "</planmaxx_agent_request>\n"
}

func ReviewIterationInstruction(summary string, reviewerDecisions []string, promotedSideAnswers []string, refinement string) string {
	return render("review_iteration.gotmpl", struct {
		Summary             string
		ReviewerDecisions   []string
		PromotedSideAnswers []string
		Refinement          string
	}{
		strings.TrimSpace(summary), nonEmptyTrimmed(reviewerDecisions),
		nonEmptyTrimmed(promotedSideAnswers), strings.TrimSpace(refinement),
	})
}

func render(name string, data any) string {
	var out bytes.Buffer
	if err := promptTemplates.ExecuteTemplate(&out, name, data); err != nil {
		panic(fmt.Sprintf("render prompt template %s: %v", name, err))
	}
	return out.String()
}

func nonEmptyTrimmed(values []string) []string {
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			out = append(out, value)
		}
	}
	return out
}
