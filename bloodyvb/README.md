# BloodyVB

A Virtual Boy emulator written in [Blood](https://blood-lang.org), running in the browser through WebAssembly. It shows the picture flat, red on black.

![BloodyVB running VUEngine Platformer Demo](docs/screenshot.png)

- **Fast**: 20 to 70× real time on one 2.1 GHz server core. [Benchmarks](docs/benchmarks.md)
- **Accurate**: random instructions leave the same registers and memory as in Mednafen, and 51 of 60 homebrew ROMs draw exactly the same dots for both eyes. [What was compared, and the differences](docs/accuracy.md)
- **Complete**: bit strings, floating point, all four background modes, both eyes, six sound channels, timer, battery saves.
- **The site**: left eye, right eye or both for red and cyan glasses; save states, rewind, fast forward, gamepad and touch controls, live layers, characters, registers and memory.

The page itself is [`site/bloodyvb`](../site/bloodyvb).

It has only been run on homebrew. Commercial games are untested.

## Build

```sh
sh ../tools/install-blood.sh   # Blood 0.0.22 into ~/.blood
sh tools/build.sh              # build/vb.wasm, copied to site/bloodyvb
```

## Test

From this folder:

```sh
node tests/cpu.mjs             # 20,000 instructions, about a second
node tests/game.mjs            # plays the bundled game: pictures, sound, timing, save states
node tests/bench.mjs game.vb   # speed
```

GitHub Actions runs these on every push. [`tests/mednafen`](tests/mednafen) has the tools that compare with Mednafen.

## Keys

| | |
|---|---|
| Left pad, right pad | arrows, `I` `J` `K` `L` |
| A, B, L, R | `X`, `Z`, `A`, `S` |
| Start, Select | `Enter`, `Shift` |
| Quick save, load | `1`, `2` |
| Fast, rewind, pause, full screen | `Space`, `Backspace`, `P`, `F` |

## How it works

| File | What it is |
|---|---|
| `core/cpu.blood` | The V810 processor at 20 MHz, with its instruction cache and pipeline timing. |
| `core/bits.blood`, `core/float.blood` | Bit string and floating point instructions. |
| `core/vip.blood` | Display timing, registers, interrupts, and turning the frame buffer into light. |
| `core/draw.blood` | Draws the 32 layers, eight rows at a time: flat, wavy, affine and objects. |
| `core/vsu.blood` | Sound, mixed to 48 kHz stereo. |
| `core/board.blood` | Memory map, timer, controller, link port. |
| `core/machine.blood` | Puts it together, and the functions JavaScript calls. |
| `../site/bloodyvb/app.js` | The page. `../site/shared/` has the screen, sound, input and storage. |

The processor runs until the next moment some hardware needs attention. Games spend a lot of that time in a loop, waiting. If a whole round of a loop changes no register, writes nothing and reads nothing that moves by itself, every round until that moment is the same, so they are skipped. The result is identical to the cycle, and 2.6 to 4.6 times faster.

## Not done

- The link cable: the port works, but nothing is ever at the other end.
- Extra wait states of slow cartridges and video memory, which nobody has published measurements for.

## Credits

Most of what is known about this machine comes from the [Sacred Tech Scroll](https://files.virtual-boy.com/download/978651/stsvb.html) by Guy Perfect. Mednafen and Red Viper settled questions it leaves open; none of their code is used. The bundled game is [VUEngine Platformer Demo](https://github.com/VUEngine/VUEngine-Platformer-Demo) by Jorge Eremiev and Christian Radke (MIT). Full notices: [site/THIRD-PARTY.txt](../site/THIRD-PARTY.txt).

Not affiliated with Nintendo or the Blood project.
