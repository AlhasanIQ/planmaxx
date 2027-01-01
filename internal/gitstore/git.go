// Package gitstore implements the local Git operations shared by review bundles
// and the legacy bare repository importer.
package gitstore

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"sort"
	"strings"
	"time"
)

const PlanFile = "plan.source"

func HashObject(repo string, content []byte) (string, error) {
	out, err := Output(repo, content, "hash-object", "-w", "--stdin")
	return strings.TrimSpace(string(out)), err
}

func MakeTree(repo string, entries map[string]string) (string, error) {
	names := make([]string, 0, len(entries))
	for name := range entries {
		names = append(names, name)
	}
	sort.Strings(names)
	var input bytes.Buffer
	for _, name := range names {
		fmt.Fprintf(&input, "100644 blob %s\t%s\n", entries[name], name)
	}
	out, err := Output(repo, input.Bytes(), "mktree")
	return strings.TrimSpace(string(out)), err
}

func CommitTree(repo, tree, parent, message string, when time.Time) (string, error) {
	args := []string{"commit-tree", tree}
	if parent != "" {
		args = append(args, "-p", parent)
	}
	if strings.TrimSpace(message) == "" {
		message = "PlanMaxx review update"
	}
	command := exec.Command("git", append([]string{"--git-dir", repo}, args...)...)
	command.Stdin = strings.NewReader(message + "\n")
	date := when.UTC().Format(time.RFC3339)
	command.Env = append(Environment(), "GIT_AUTHOR_DATE="+date, "GIT_COMMITTER_DATE="+date)
	out, err := command.Output()
	if err != nil {
		return "", CommandError(args, out, err)
	}
	return strings.TrimSpace(string(out)), nil
}

func RefOID(repo, ref string) (string, error) {
	out, err := Output(repo, nil, "rev-parse", "--verify", ref)
	if err != nil {
		if isMissingRevision(err) {
			return "", nil
		}
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

func ReadPlanAt(repo, revision string) (string, error) {
	data, err := Output(repo, nil, "show", revision+":"+PlanFile)
	if err == nil {
		return string(data), nil
	}
	legacy, legacyErr := Output(repo, nil, "show", revision+":plan.md")
	if legacyErr != nil {
		return "", err
	}
	return string(legacy), nil
}

func Output(repo string, input []byte, args ...string) ([]byte, error) {
	full := args
	if repo != "" {
		full = append([]string{"--git-dir", repo}, args...)
	}
	command := exec.Command("git", full...)
	if input != nil {
		command.Stdin = bytes.NewReader(input)
	}
	command.Env = Environment()
	out, err := command.Output()
	if err != nil {
		return nil, CommandError(args, out, err)
	}
	return out, nil
}

// Environment keeps workspace settings, hooks and inherited Git variables
// from redirecting writes to an unrelated repository.
func Environment() []string {
	var env []string
	for _, pair := range os.Environ() {
		key, _, _ := strings.Cut(pair, "=")
		if !strings.HasPrefix(strings.ToUpper(key), "GIT_") {
			env = append(env, pair)
		}
	}
	return append(env, "LC_ALL=C",
		"GIT_CONFIG_COUNT=1", "GIT_CONFIG_KEY_0=core.hooksPath", "GIT_CONFIG_VALUE_0="+os.DevNull,
		"GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL="+os.DevNull, "GIT_TERMINAL_PROMPT=0",
		"GIT_AUTHOR_NAME=PlanMaxx", "GIT_AUTHOR_EMAIL=planmaxx@local",
		"GIT_COMMITTER_NAME=PlanMaxx", "GIT_COMMITTER_EMAIL=planmaxx@local",
	)
}

type gitExecError struct {
	args   []string
	output string
	err    error
}

func (e *gitExecError) Error() string {
	return fmt.Sprintf("git %s: %v: %s", strings.Join(e.args, " "), e.err, strings.TrimSpace(e.output))
}

func (e *gitExecError) Unwrap() error { return e.err }

func CommandError(args []string, output []byte, err error) error {
	var exit *exec.ExitError
	if errors.As(err, &exit) && len(exit.Stderr) > 0 {
		output = exit.Stderr
	}
	return &gitExecError{args: append([]string(nil), args...), output: string(output), err: err}
}

func isMissingRevision(err error) bool {
	var execErr *gitExecError
	return errors.As(err, &execErr) && strings.Contains(execErr.output, "Needed a single revision")
}
