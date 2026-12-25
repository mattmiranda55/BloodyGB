# BloodyLinux

A 32-bit RISC-V computer written in [Blood](https://blood-lang.org), running in the browser through WebAssembly, and running Linux.

![BloodyLinux drawing the Mandelbrot set](docs/screenshot.png)

- **Real Linux**: kernel 6.18 with BusyBox and Lua, built from unmodified source. The same file boots on QEMU.
- **Quick**: 0.4 seconds from power on to a shell, then 200 to 290 million instructions a second. [Benchmarks](docs/benchmarks.md)
- **Accurate**: passes all 75 official RISC-V tests that apply. [What was compared](docs/accuracy.md)
- **Small**: processor, devices and terminal are one 31 KB WebAssembly file. The kernel with all its programs is a 2.2 MB download.
- **The site**: save the whole machine and carry on later, scrollback, copy and paste, extra keys on phones, live registers and memory.

The page itself is [`site/bloodylinux`](../site/bloodylinux).

## Build

```sh
sh ../tools/install-blood.sh   # Blood 0.0.22 into ~/.blood
sh tools/build.sh              # build/linux.wasm, copied to site/bloodylinux
sh image/build.sh              # only to change Linux itself: an hour or two, 12 GB of disk
sh image/sources.sh            # collects the source of everything in the kernel
```

[`image/`](image) is everything that decides what is in the kernel: versions, configuration, and the files in `/root` and `/etc`. The script downloads the sources with [Buildroot](https://buildroot.org), checks their hashes, and puts the result in `site/bloodylinux/linux.bin`.

## Test

From this folder:

```sh
sh tests/riscv-tests.sh && node tests/cpu.mjs   # the official tests; needs clang and lld
node tests/term.mjs                             # the terminal
node tests/boot.mjs                             # boots Linux and uses it
node tests/bench.mjs                            # speed
```

GitHub Actions runs these on every push.

## How it works

| File | What it is |
|---|---|
| `core/cpu.blood` | The processor: RV32IMA with machine and user mode, traps and control registers. |
| `core/decode.blood` | Takes instructions apart once and remembers them. |
| `core/board.blood` | Timer, interrupt controller, serial port, clock and power switch, laid out like QEMU's `virt` board. |
| `core/term.blood` | The terminal: a VT100 with colours, a second screen and 1,000 lines of history. |
| `core/machine.blood` | The main loop, and the functions JavaScript calls. |
| `../site/bloodylinux/machine.js` | Memory, clock, and the device tree that tells Linux what is there. |
| `../site/bloodylinux/worker.js` | Runs the machine in the background. |
| `../site/bloodylinux/terminal.js` | Draws the terminal and reads the keyboard. |

The processor runs until the next moment an interrupt could come, without looking for one in between. When Linux has nothing to do it says so (`WFI`), and the machine sleeps until its timer or a key.

There is no memory management unit. Linux supports that, with limits: programs share one address space, and there is no `fork`, only `vfork`, so the shell is BusyBox's `hush`. To try the same kernel on QEMU: `qemu-system-riscv32 -M virt -cpu rv32,mmu=false -m 64 -bios none -kernel build/Image -append console=ttyS0 -nographic`.

## Not here

- Network and disk. Files live in memory until the machine restarts, unless you save it.
- Floating point instructions, compressed instructions, memory protection and debug triggers. All are optional in RISC-V, and the kernel is built without them.

## Credits

[mini-rv32ima](https://github.com/cnlohr/mini-rv32ima) by Charles Lohr showed that so little is enough for Linux, and was what the processor was compared with. None of its code is used. Linux, BusyBox, uClibc-ng and Lua belong to their authors: see [site/THIRD-PARTY.txt](../site/THIRD-PARTY.txt).

Not affiliated with the Linux Foundation or the Blood project. Linux is the registered trademark of Linus Torvalds.
