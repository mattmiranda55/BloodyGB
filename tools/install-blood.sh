#!/bin/sh
# Install the exact Blood compiler this project is written for (it changes between versions).
set -eu
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
git init -q "$T"
git -C "$T" fetch -q --depth 1 https://github.com/anomalyco/blood.git cf855fededea62b4de75d9ea392a6348aeffe0da
git -C "$T" checkout -q FETCH_HEAD
sh "$T/tools/install/install.sh" --version 0.0.22
