#!/bin/sh
# Build the core for the browser and tests: build/linux.wasm
set -e
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
mkdir -p build ../site/bloodylinux
blood build core --cdylib --release --target wasm32-unknown-unknown -o build/linux.wasm
cp build/linux.wasm ../site/bloodylinux/linux.wasm
