#!/bin/sh
# Check every instruction against the SingleStepTests SM83 suite: 1000 cases for each of 500 opcodes,
# comparing registers, memory and every bus access. Then DAA for every input.
#   tests/cpu/run.sh [folder with the suite's v1 folder]
set -eu
cd "$(dirname "$0")/../.."
export PATH="$HOME/.blood/bin:$PATH"
W=build/cpu-test; rm -rf "$W"; mkdir -p "$W/core"
cp core/cpu.blood core/ops.blood tests/cpu/flat.blood core/package.blood "$W/core/"
cp workspace.blood "$W/"
(cd "$W" && blood build core --cdylib --release --target wasm32-unknown-unknown -o cpu.wasm)
SUITE=${1:-build/sm83}
[ -d "$SUITE" ] || git clone -q --depth 1 https://github.com/SingleStepTests/sm83.git "$SUITE"
# Four processes, a quarter of the opcodes each.
pids=
for part in 0 1 2 3; do node tests/cpu/sst.mjs "$W/cpu.wasm" "$SUITE/v1" "$part" 4 & pids="$pids $!"; done
node tests/cpu/daa.mjs "$W/cpu.wasm" & pids="$pids $!"
for p in $pids; do wait "$p"; done
