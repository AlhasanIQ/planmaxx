package cli

import (
	"bytes"
	"errors"
	"fmt"
	"html/template"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"
)

func newInitCommand() *cobra.Command {
	var title string
	cmd := &cobra.Command{
		Use:   "init [plan-file]",
		Short: "Create an editable HTML or Markdown plan",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			path := "plan.html"
			if len(args) == 1 {
				path = args[0]
			}
			title := strings.Join(strings.Fields(title), " ")
			if title == "" {
				return errors.New("plan title must not be blank")
			}
			var content bytes.Buffer
			switch strings.ToLower(filepath.Ext(path)) {
			case ".html", ".htm":
				if err := initialHTMLPlan.Execute(&content, title); err != nil {
					return fmt.Errorf("render HTML plan: %w", err)
				}
			case ".md", ".markdown":
				fmt.Fprintf(&content, initialMarkdownPlan, markdownPlanTitle.Replace(title))
			default:
				return fmt.Errorf("unsupported plan extension %q: use .html, .htm, .md, or .markdown", filepath.Ext(path))
			}

			file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o666)
			if err != nil {
				if errors.Is(err, os.ErrExist) {
					return fmt.Errorf("plan already exists at %q", path)
				}
				return fmt.Errorf("create plan: %w", err)
			}
			_, writeErr := content.WriteTo(file)
			if err := errors.Join(writeErr, file.Close()); err != nil {
				_ = os.Remove(path)
				return fmt.Errorf("write plan %q: %w", path, err)
			}
			fmt.Fprintf(cmd.ErrOrStderr(), "Created %q. Edit it, then open it with planmaxx review.\n", path)
			return nil
		},
	}
	cmd.Flags().StringVar(&title, "title", "Plan", "Title of the new plan")
	return cmd
}

var markdownPlanTitle = strings.NewReplacer(
	`\`, `\\`, "#", `\#`, "*", `\*`, "_", `\_`,
	"[", `\[`, "]", `\]`, "~", `\~`, "`", "\\`",
	"&", "&amp;", "<", "&lt;", ">", "&gt;",
)

const initialMarkdownPlan = `# %s

## Goal

Describe the outcome and what success looks like.

## Steps

1. Describe the first concrete change and where it belongs.
2. Note dependencies and the order of remaining changes.

## Verification

List the checks to run and the results you expect.

## Fallback

Describe how to recover if a check fails or the change must be rolled back.
`

var initialHTMLPlan = template.Must(template.New("plan").Parse(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>{{.}}</title>
  <style>
    body { margin: 0; padding: 0; font: 1rem/1.65 system-ui, sans-serif; }
    main { max-width: 48rem; margin: auto; padding: clamp(1.25rem, 5vw, 3.5rem); }
    header { padding: .5rem 0 1rem 1rem; border-inline-start: 4px solid #0e8a78; }
    h1 { margin: 0; font-size: clamp(2rem, 6vw, 3rem); line-height: 1.12; letter-spacing: -.035em; overflow-wrap: anywhere; }
    section { padding-block: 1.25rem; border-block-end: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
    h2 { margin: 0 0 .4rem; font-size: 1.16rem; color: light-dark(#08695c, #6edac8); }
    p, ol { margin: 0; }
    ol { padding-inline-start: 1.4rem; }
    li + li { margin-block-start: .35rem; }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>{{.}}</h1>
    </header>
    <section>
      <h2>Goal</h2>
      <p>Describe the outcome and what success looks like.</p>
    </section>
    <section>
      <h2>Steps</h2>
      <ol>
        <li>Describe the first concrete change and where it belongs.</li>
        <li>Note dependencies and the order of remaining changes.</li>
      </ol>
    </section>
    <section>
      <h2>Verification</h2>
      <p>List the checks to run and the results you expect.</p>
    </section>
    <section>
      <h2>Fallback</h2>
      <p>Describe how to recover if a check fails or the change must be rolled back.</p>
    </section>
  </main>
</body>
</html>
`))
