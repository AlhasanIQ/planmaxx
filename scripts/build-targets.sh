#!/usr/bin/env bash
# Cross-compile the release targets in one Go cache. With no tag, check builds only.
set -euo pipefail
tag=${1:-}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GOFLAGS='-trimpath -mod=readonly -buildvcs=true' CGO_ENABLED=0
ldflags='-s -w -buildid='
if [[ -n "$tag" ]]; then
  [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([.-].*)?$ ]] || exit 1
  version=${tag#v}
  pkg=github.com/AlhasanIQ/planmaxx/internal/version
  ldflags+=" -X $pkg.Version=$version -X $pkg.Commit=$(git rev-parse HEAD) -X $pkg.Date=$(git show -s --format=%cI HEAD)"
  mkdir -p dist "$tmp/examples"
  cp README.md LICENSE internal/cli/THIRD_PARTY_NOTICES.txt SKILL.md "$tmp/"
  cp examples/dock.html "$tmp/examples/"
fi
for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64; do
  export GOOS=${target%/*} GOARCH=${target#*/}
  bin=planmaxx
  if [[ $GOOS == windows ]]; then bin=planmaxx.exe; fi
  echo "Building $target"
  go build -ldflags="$ldflags" -o "$tmp/$bin" ./cmd/planmaxx
  if [[ -n "$tag" ]]; then
    tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner \
      -czf "dist/planmaxx_${version}_${GOOS}_${GOARCH}.tar.gz" -C "$tmp" .
  fi
  rm "$tmp/$bin"
done
