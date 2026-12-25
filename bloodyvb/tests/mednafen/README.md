# Comparing with Mednafen

```sh
sh tests/mednafen/build.sh                                  # needs git, make, g++ and clang
node tests/cpu.mjs --update build/mednafen/cpu              # record what Mednafen's CPU does
node tests/mednafen/screens.mjs <folder of .vb files>       # compare pictures
```

This downloads [beetle-vb-libretro](https://github.com/libretro/beetle-vb-libretro), which is under the GPL, into `build/`. None of it is in this repository or in the emulator; only checksums of its results are, in `tests/expected.bin`.
