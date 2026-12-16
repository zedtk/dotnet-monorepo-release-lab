#!/usr/bin/env bash
# Prints the actionlint version and SHA256 to write in pr.yml's "Lint the workflows" step
# (ACTIONLINT_VERSION and ACTIONLINT_SHA256). Dependabot does not update them: see docs/adopting.md,
# "Rules for maintainers".
#
# Usage: tools/bump-actionlint.sh [version]    (default: the latest release; needs gh and curl)
#
# The hash computed here from the downloaded tarball is the one to write. GitHub's asset digest and the
# release's checksums file come from the same place as the tarball, so they only confirm the download.
set -euo pipefail

version="${1:-$(gh release view --repo rhysd/actionlint --json tagName --jq .tagName)}"
version="${version#v}"
archive="actionlint_${version}_linux_amd64.tar.gz"
base="https://github.com/rhysd/actionlint/releases/download/v${version}"

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

curl -sSfL -o "$workdir/$archive" "$base/$archive"
if command -v sha256sum > /dev/null; then
    sha256="$(sha256sum "$workdir/$archive" | cut -d ' ' -f 1)"
else
    sha256="$(shasum -a 256 "$workdir/$archive" | cut -d ' ' -f 1)"
fi

digest="$(gh release view "v${version}" --repo rhysd/actionlint --json assets \
    --jq ".assets[] | select(.name == \"${archive}\") | .digest")"
listed="$(curl -sSfL "$base/actionlint_${version}_checksums.txt" | grep " ${archive}\$" | cut -d ' ' -f 1 || true)"

echo "ACTIONLINT_VERSION: ${version}"
echo "ACTIONLINT_SHA256: ${sha256}"
echo
echo "GitHub's asset digest:   ${digest:-none}"
echo "Release checksums file:  ${listed:-none}"
if { [ -n "$digest" ] && [ "$digest" != "sha256:${sha256}" ]; } || { [ -n "$listed" ] && [ "$listed" != "$sha256" ]; }; then
    echo "The download does not match the release's own hashes: do not use it." >&2
    exit 1
fi
if [ -z "$digest" ] && [ -z "$listed" ]; then
    echo "Nothing confirmed the download: check the hash another way." >&2
fi
echo
echo "Read the release notes before bumping (a new check can fail workflows that passed before):"
echo "https://github.com/rhysd/actionlint/releases/tag/v${version}"
