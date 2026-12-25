#!/bin/sh
# After build.sh: every source file, patch and licence that went into the kernel, as build/sources.tar.
set -e
cd "$(dirname "$0")"
out="$(cd .. && pwd)/build"; work="${WORK:-$out}/buildroot"
make -C "$work"/buildroot-2026.11 O="$work/output" legal-info
tar cf "$out/sources.tar" -C "$work/output/legal-info" . -C "$PWD/.." image
echo "ok: build/sources.tar"
