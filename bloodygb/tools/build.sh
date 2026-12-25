#!/bin/sh
# Build the core for the browser and tests: build/gb.wasm
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
python3 tools/gen_ops.py
mkdir -p build
blood build core --cdylib --release --target wasm32-unknown-unknown -o build/gb.wasm
cp build/gb.wasm ../site/bloodygb/gb.wasm
