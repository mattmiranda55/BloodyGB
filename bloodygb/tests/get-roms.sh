#!/bin/sh
# Download the test ROM collection, check it, and unpack it into build/roms.
set -eu
cd "$(dirname "$0")/.."
[ -d build/roms ] && exit 0
mkdir -p build
curl -fsSL --retry 3 -o build/roms.zip https://github.com/c-sp/game-boy-test-roms/releases/download/v7.0/game-boy-test-roms-v7.0.zip
echo "b9a9d7a1075aa35a3d07c07c34974048672d8520dca9e07a50178f5860c3832c  build/roms.zip" | sha256sum -c -
mkdir build/roms.part && unzip -q build/roms.zip -d build/roms.part && mv build/roms.part build/roms
