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
