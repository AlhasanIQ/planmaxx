#!/usr/bin/env bash
# Build both architectures for one OS at a time on a four-core runner.
set -euo pipefail
tag=${1:-}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GOFLAGS='-trimpath -mod=readonly -buildvcs=true' CGO_ENABLED=0
ldflags='-s -w -buildid='
if [[ -n "$tag" ]]; then
  [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([.-][A-Za-z0-9.-]+)?$ ]] || exit 1
  version=${tag#v}
  pkg=github.com/AlhasanIQ/planmaxx/internal/version
  ldflags+=" -X $pkg.Version=$version -X $pkg.Commit=$(git rev-parse HEAD) -X $pkg.Date=$(git show -s --format=%cI HEAD)"
  mkdir -p dist
fi

build() {
  local dir="$tmp/$1-$2" bin=planmaxx
  export GOOS=$1 GOARCH=$2
  if [[ $GOOS == windows ]]; then bin=planmaxx.exe; fi
  echo "Building $GOOS/$GOARCH"
  mkdir -m 700 "$dir"
  go build -p 2 -ldflags="$ldflags" -o "$dir/$bin" ./cmd/planmaxx
  if [[ -n "$tag" ]]; then
    mkdir "$dir/examples"
    cp README.md LICENSE internal/cli/THIRD_PARTY_NOTICES.txt SKILL.md "$dir/"
    cp examples/dock.html "$dir/examples/"
    tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner \
      -czf "dist/planmaxx_${version}_${GOOS}_${GOARCH}.tar.gz" -C "$dir" .
  fi
}

for os in linux darwin windows; do
  build "$os" amd64 &
  amd64=$!
  build "$os" arm64 &
  arm64=$!
  status=0
  wait "$amd64" || status=$?
  wait "$arm64" || status=$?
  if ((status)); then exit "$status"; fi
done
