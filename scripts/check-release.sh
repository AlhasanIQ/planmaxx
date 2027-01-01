#!/usr/bin/env bash
# Check what the installer will actually download.
set -euo pipefail
tag=$1
version=${tag#v}
commit=$(git rev-parse HEAD)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
archives=(dist/planmaxx_*.tar.gz)
test "${#archives[@]}" -eq 6
for os in linux darwin windows; do
  bin=planmaxx
  if [[ $os == windows ]]; then bin=planmaxx.exe; fi
  for arch in amd64 arm64; do
    archive="dist/planmaxx_${version}_${os}_${arch}.tar.gz"
    dir="$tmp/$os-$arch"
    mkdir "$dir"
    tar -xzf "$archive" -C "$dir"
    for file in README.md LICENSE SKILL.md examples/dock.html; do
      cmp "$file" "$dir/$file"
    done
    cmp internal/cli/THIRD_PARTY_NOTICES.txt "$dir/THIRD_PARTY_NOTICES.txt"
    info=$(go version -m "$dir/$bin")
    for field in GOOS="$os" GOARCH="$arch" vcs.revision="$commit" vcs.modified=false; do
      grep -Fx $'\tbuild\t'"$field" <<< "$info"
    done
    if [[ $os/$arch == linux/amd64 ]]; then
      "$dir/$bin" version | grep -Fx "planmaxx version $version"
      "$dir/$bin" --version | grep -Fx "commit $commit"
      PLANMAXX_BINARY="$dir/$bin" ./scripts/e2e-smoke.sh
    fi
  done
done
cp install.sh install.ps1 SKILL.md dist/
(cd dist && sha256sum planmaxx_*.tar.gz SKILL.md install.sh install.ps1 > checksums.txt)
