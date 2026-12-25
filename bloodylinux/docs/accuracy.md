# Accuracy

What was compared, and with what.

| Part | Compared with | Result |
|---|---|---|
| Processor | [riscv-tests](https://github.com/riscv-software-src/riscv-tests), the official suite: `rv32ui`, `rv32um`, `rv32ua`, `rv32mi` | 75 of 75 |
| Processor | [mini-rv32ima](https://github.com/cnlohr/mini-rv32ima), 40,000 random instructions: every register, the next address and 64 KB of memory | 39,014 the same. The other 986 are jumps to an address between two instructions, which the specification says must trap. mini-rv32ima doesn't check |
| Terminal | [libvterm](https://www.leonerd.org.uk/code/libvterm/), random text and control sequences | 4,328 of 4,500 the same. The rest are corner cases: moving the cursor past the edge of a scrolling part, repeating a character at the end of a line, and switching to the second screen twice |

Two official tests are left out, because they test optional features this machine doesn't have: `rv32mi-breakpoint` (debug triggers) and `rv32mi-pmpaddr` (memory protection).

## Known differences from real hardware

- An instruction always takes the same time. There are no caches or pipelines to model, so programs can't measure them.
- Loads and stores that aren't aligned just work. RISC-V lets a machine choose.
- `LR`/`SC` reservations are for one word, and only this processor can break them.
- The serial port sends instantly, at any speed.
- The clock follows the browser's. If the machine can't keep up, or the tab was in the background, time inside is caught up afterwards.
