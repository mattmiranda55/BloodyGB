#!/bin/sh
# Fetch and build the official RISC-V tests: build/riscv-tests/bin. Needs git, clang and lld.
set -e
cd "$(dirname "$0")/.."
src=build/riscv-tests/src; out=build/riscv-tests/bin
commit=d11abcf43810c3f3abcb3e033d4b7de165cd07e7; env=6de71edb142be36319e380ce782c3d1830c65d68
fetch() { git init -q "$1" && git -C "$1" fetch -q --depth 1 "https://github.com/$2" "$3" && git -C "$1" checkout -q FETCH_HEAD; }
if [ ! -d $src ]; then mkdir -p build/riscv-tests; fetch $src riscv-software-src/riscv-tests $commit; rmdir $src/env 2>/dev/null || true; fetch $src/env riscv/riscv-test-env $env; fi
mkdir -p $out
for set in rv32ui rv32um rv32ua rv32mi; do
  for f in $src/isa/$set/*.S; do
    name=$set-$(basename "$f" .S)
    case $name in
      rv32mi-breakpoint|rv32mi-pmpaddr) continue ;; # debug triggers and memory protection: optional, not here
    esac
    clang --target=riscv32 -march=rv32ima_zicsr_zifencei -mabi=ilp32 -mno-relax -nostdlib -static -fuse-ld=lld \
      -I$src/env/p -I$src/isa/macros/scalar -T$src/env/p/link.ld "$f" -o "$out/$name.elf"
  done
done
