#!/bin/sh
# Build and check the CPU prototype. Needs blood 0.0.22, clang with wasm-ld, node, python3, git.
set -eu
cd "$(dirname "$0")"
[ -d sm83 ] || git clone -q --depth 1 https://github.com/SingleStepTests/sm83.git sm83
python3 gen.py
blood build core --cdylib --release --target wasm32-unknown-unknown -o gb.wasm
python3 cgen.py
clang --target=wasm32 -O3 -msimd128 -nostdlib -Wno-everything -Wl,--no-entry -Wl,--strip-all -o twin.wasm twin.c
pids=
for f in gb_test_flat gb_test_fields; do
    node sst.mjs gb.wasm $f sm83/v1 & pids="$pids $!"
    node daa.mjs gb.wasm $f & pids="$pids $!"
done
for p in $pids; do wait "$p"; done
[ "${1:-}" = --no-bench ] || node bench.mjs
