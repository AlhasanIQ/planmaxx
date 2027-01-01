package cli

import (
	"bytes"
	"os"
	"strings"
	"testing"
)

func TestInitCommandCreatesPlan(t *testing.T) {
	for _, test := range []struct {
		name   string
		path   string
		args   []string
		marker string
	}{
		{"default HTML", "plan.html", nil, "<h1>Rollout &lt;script&gt; &amp; checks</h1>"},
		{"explicit HTML", "rollout.HTML", []string{"rollout.HTML"}, "<title>Rollout &lt;script&gt; &amp; checks</title>"},
		{"Markdown", "rollout.md", []string{"rollout.md"}, "# Rollout &lt;script&gt; &amp; checks"},
		{"long Markdown extension", "rollout.markdown", []string{"rollout.markdown"}, "## Verification"},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Chdir(t.TempDir())
			var stdout, stderr bytes.Buffer
			cmd := NewRootCommand(&stdout, &stderr)
			args := append([]string{"init", "--title", "Rollout <script> & checks"}, test.args...)
			cmd.SetArgs(args)
			if err := cmd.Execute(); err != nil {
				t.Fatal(err)
			}
			data, err := os.ReadFile(test.path)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Contains(data, []byte(test.marker)) || bytes.Contains(data, []byte("<script>")) {
				t.Fatalf("unexpected template %q", data)
			}
			for _, heading := range []string{"Goal", "Steps", "Verification", "Fallback"} {
				if !bytes.Contains(data, []byte(heading)) {
					t.Fatalf("template missing heading %q", heading)
				}
			}
			if stdout.Len() != 0 || !strings.Contains(stderr.String(), "planmaxx review") {
				t.Fatalf("unexpected command output stdout=%q stderr=%q", &stdout, &stderr)
			}
		})
	}
}

func TestInitCommandRefusesExistingAndUnsupportedFiles(t *testing.T) {
	t.Chdir(t.TempDir())
	const path = "plan.html"
	const contents = "existing plan"
	if err := os.WriteFile(path, []byte(contents), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		args []string
		err  string
	}{
		{[]string{"init"}, "already exists"},
		{[]string{"init", "plan.txt"}, "unsupported plan extension"},
		{[]string{"init", "other.html", "--title", " "}, "must not be blank"},
	} {
		var stdout, stderr bytes.Buffer
		cmd := NewRootCommand(&stdout, &stderr)
		cmd.SetArgs(test.args)
		if err := cmd.Execute(); err == nil || !strings.Contains(err.Error(), test.err) {
			t.Fatalf("init %v: %v", test.args, err)
		}
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != contents {
		t.Fatalf("existing plan changed to %q, error %v", data, err)
	}
	files, err := os.ReadDir(".")
	if err != nil || len(files) != 1 {
		t.Fatalf("unexpected files %v, error %v", files, err)
	}
}
