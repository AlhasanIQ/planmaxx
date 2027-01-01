#!/usr/bin/env bash
set -euo pipefail

# Scan every reachable commit, including merges. Keep the rules outside the
# checkout so a project-local config cannot silently turn off the default rules.
version=8.30.1
sha=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
root=$(git rev-parse --show-toplevel)
if [[ $(git rev-parse --is-shallow-repository) == true ]]; then
  echo "Full history required for secret scanning" >&2
  exit 1
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
curl --fail --silent --show-error --location --retry 3 \
  "https://github.com/gitleaks/gitleaks/releases/download/v$version/gitleaks_${version}_linux_x64.tar.gz" -o scanner.tar.gz
echo "$sha  scanner.tar.gz" | sha256sum -c -
tar -xzf scanner.tar.gz gitleaks
printf '[extend]\nuseDefault = true\n' > rules.toml
./gitleaks git --config rules.toml --redact=100 --log-opts='--all --full-history -m' "$root"
