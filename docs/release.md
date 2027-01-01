# Release

Tags matching `v*` trigger GitHub Actions to build and publish self-contained
archives with third-party notices for Linux, macOS, and Windows on amd64 and arm64. Releases also include
`SKILL.md`, `install.sh`, `install.ps1`, checksums, and GitHub's tagged source
archive.

Push the release commit to main before tagging it. The release needs a main
CI run for that exact commit. A known failure or missing run blocks publication.
For patch and minor tags, tests still running at publication continue on main.
For major versions (`vX.0.0`), publication waits for main CI to pass. Tags with
a prerelease suffix are marked as prereleases.

The read-only build job checks history, notices, skill parity and the shell
installer. It checks all six archives against their source commit, target
and packaged files, then runs a review and reads the handoff from the
packaged Linux executable. A separate publish job verifies the checksums
and tag before creating the release. Published assets are never overwritten.

For a local preflight on a clean release commit, run these commands on
Linux amd64 with Go, Bun, Git, Node and GNU tar available.

```bash
version=v0.12.3
(cd web && bun install --frozen-lockfile)
./scripts/build-web.sh
go mod download
bun scripts/notices.mjs --check
./scripts/check-secrets.sh
./scripts/build-targets.sh "$version"
./scripts/check-release.sh "$version"
```

Push main first, confirm CI has started on the intended commit, and create
the annotated tag. Substitute the new version in the preflight above.

```bash
git push origin main
git tag -a "$version" -m "Release PlanMaxx $version"
git push origin "$version"
gh release view "$version"
```

Follow the main checks through completion. If they find a product regression
after publication, mark the affected release as a prerelease to keep it out
of latest-version installs and ship a new patch. Existing installs need the
fix too. Never move a published tag. Retry an interrupted unpublished release
using the **Release** workflow with the same tag.

After publication, install the release and verify the packaged binary:

```bash
planmaxx version
planmaxx licenses
planmaxx review --no-browser path/to/plan.md
```

Release assets use `planmaxx_<version>_<os>_<arch>.tar.gz`. Generated UI files
are embedded in binaries and are not committed.

`planmaxx update` depends on the semantic-version tag, archive naming pattern,
and `checksums.txt` asset. It selects the archive for the current OS and
architecture and verifies its checksum before replacing the executable. Keep
all three stable for every release.

To rebuild from source:

```bash
cd web && bun install
cd ..
./scripts/build-web.sh
go build ./cmd/planmaxx
```
