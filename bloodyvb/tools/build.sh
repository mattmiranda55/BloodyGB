#!/bin/sh
# Build the core for the browser and tests: build/vb.wasm
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
mkdir -p build ../site/bloodyvb
blood build core --cdylib --release --target wasm32-unknown-unknown -o build/vb.wasm
cp build/vb.wasm ../site/bloodyvb/vb.wasm
