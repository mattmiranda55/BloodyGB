#!/bin/sh
# Build the kernel and its files from source: build/Image. Needs about 12 GB of disk and an hour or two.
# The needed packages on Ubuntu: build-essential bc cpio file rsync unzip wget flex bison
set -e
cd "$(dirname "$0")"
version=2026.11
out="$(cd .. && pwd)/build"; work="${WORK:-$out}/buildroot"
mkdir -p "$out" "$work"
if [ ! -d "$work/buildroot-$version" ]; then
  wget -q -O "$work/b.tar.xz" "https://buildroot.org/downloads/buildroot-$version.tar.xz"
  echo "55ca95e9c864403ebd87e346110a68d8c079644e9922cd886872674e4797d616  $work/b.tar.xz" | sha256sum -c -
  tar xf "$work/b.tar.xz" -C "$work"
fi
export FORCE_UNSAFE_CONFIGURE=1 # lets it build as root, in a container
make -s -C "$work/buildroot-$version" O="$work/output" BR2_EXTERNAL="$PWD" bloodylinux_defconfig
make -C "$work/buildroot-$version" O="$work/output" BR2_JLEVEL="$(nproc)"
cp "$work/output/images/Image" "$out/Image"
gzip -9 -n -c "$out/Image" > ../../site/bloodylinux/linux.bin
