#!/usr/bin/env bash
# Builds the packaged native distribution of sasso/native for one platform,
# the same way locally and in .github/workflows/native-dist.yml, so a
# consumer can check a local build against the released digest:
#
#   napi/build-dist.sh <linux-x64|linux-arm64|darwin-arm64|darwin-x64> [out-dir]
#
# The Rust toolchain is pinned below (the core's MSRV is lower; this is the
# release compiler). Paths are remapped and the addon is stripped by cargo,
# so the bytes do not depend on where the checkout or the cargo home lives.
# Prints the J-OS pin row of the archive.
set -euo pipefail

RUST_TOOLCHAIN=1.100.1

platform="${1:?usage: build-dist.sh <platform> [out-dir]}"
napi="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$napi/.." && pwd)"
out="$(mkdir -p "${2:-$root/dist}" && cd "${2:-$root/dist}" && pwd)"

case "$platform" in
  linux-x64) suffix=linux-x64-gnu; library=libsasso_napi.so ;;
  linux-arm64) suffix=linux-arm64-gnu; library=libsasso_napi.so ;;
  darwin-arm64) suffix=darwin-arm64; library=libsasso_napi.dylib ;;
  darwin-x64) suffix=darwin-x64; library=libsasso_napi.dylib ;;
  *) echo "build-dist.sh: no build for platform $platform" >&2; exit 2 ;;
esac

export CARGO_PROFILE_RELEASE_STRIP=symbols
export RUSTFLAGS="--remap-path-prefix=$root=/build --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"

cd "$napi"
if [ -n "${RUST_TARGET:-}" ]; then
  cargo "+$RUST_TOOLCHAIN" build --release --locked --target "$RUST_TARGET"
  target_dir="$(cargo "+$RUST_TOOLCHAIN" metadata --format-version 1 --no-deps | python3 -c 'import json,sys; print(json.load(sys.stdin)["target_directory"])')"
  artifact="$target_dir/$RUST_TARGET/release/$library"
else
  cargo "+$RUST_TOOLCHAIN" build --release --locked
  target_dir="$(cargo "+$RUST_TOOLCHAIN" metadata --format-version 1 --no-deps | python3 -c 'import json,sys; print(json.load(sys.stdin)["target_directory"])')"
  artifact="$target_dir/release/$library"
fi
cp "$artifact" npm/sasso.node

name="sasso-native-$suffix"
stage="$(mktemp -d)"
node package-native.mjs npm/sasso.node "$stage/$name" >/dev/null
python3 dist-archive.py archive "$stage/$name" "$out/$name.tar.gz"
rm -rf "$stage"
python3 dist-archive.py pin-row "$out/$name.tar.gz" sasso.node
