#!/bin/sh
# Build Mednafen's Virtual Boy core and the two programs here into ../../build/mednafen.
set -e
cd "$(dirname "$0")"
out=../../build/mednafen; mkdir -p $out
[ -d $out/src ] || git clone --depth 1 https://github.com/libretro/beetle-vb-libretro $out/src
make -s -j4 -C $out/src platform=unix >/dev/null 2>&1
i="-DINLINE=inline -DWANT_32BPP -I$out/src -I$out/src/mednafen -I$out/src/mednafen/include -I$out/src/libretro-common/include"
clang -O2 -w $i -c $out/src/mednafen/hw_cpu/v810/fpu-new/softfloat.c -o $out/softfloat.o
clang++ -O2 -w $i cpu.cpp $out/softfloat.o -o $out/cpu
clang -O2 $i screens.c -o $out/screens -ldl
