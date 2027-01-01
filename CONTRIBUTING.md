# Contributing

PlanMaxx uses Go for the CLI/server and React for the review UI.

```bash
cd web && bun install
cd ..
./scripts/build-web.sh
go test ./...
go vet ./...
cd web && bun test && bunx tsc --noEmit
```

Keep generated `internal/review/static/`, autosaves, and environment files out
of commits. Keep prompts in `internal/prompts/templates/`.

## Dependency changes

After updating dependencies, run `go mod tidy`, `go mod download` and a frozen Bun
install in the web directory. Run `bun scripts/notices.mjs` from the repository
root and review the notice diff for licensing, attribution and source obligations.
The generator includes all required Go modules across platforms, the Go runtime,
the production web dependency graph and the Vite and Tailwind helpers.
CI checks the generated text byte for byte and rejects missing or unreviewed web
licenses. The Linux secret scan uses a checksum-pinned Gitleaks release and a
full Git checkout. Run `./scripts/check-secrets.sh` to repeat it locally.

## What CI runs

Every push to main and every pull request gets a full Git history scan. CI
can reuse a successful main result for the exact base commit when the only
changes are Markdown under `docs/` or edits to the README, changelog, contributing
guide, product brief, roadmap or security policy. If that result is missing
or unavailable, CI runs the suite. Skill edits always run the suite.

For a full run, CI builds the UI once. Linux and Windows embed the same
artifact. Linux runs the browser scenarios in isolated contexts with up to
three pages active at once. To repeat the browser checks after a local web
build, run `./scripts/e2e-browser.sh --skip-build`. To narrow the run, use
a Go subtest filter, for example

```bash
PLANMAXX_BROWSER_E2E=1 go test ./internal/e2e -run 'TestBrowserDiffRegression/edit_HTML' -count=1
```

Windows runs native process discovery, Codex attachment, atomic file writes
and a Git bundle round trip. Web-only changes skip that runner. Linux runs
the full Go suite, web tests, browser scenarios, type checking and vet.
Cross-compilation and the packaged smoke test run on release tags.
