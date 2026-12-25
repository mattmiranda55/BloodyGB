# Benchmarks

One core of a 2.1 GHz server CPU, Node 22, on an otherwise idle machine. Best of six rounds. `node tests/bench.mjs`.

| | |
|---|---|
| From power on to the shell | 0.4 s |
| Lua adding integers | 288 million instructions a second |
| Lua calling functions | 285 |
| Lua making strings | 198 |
| Lua floating point (done in software) | 264 |

In Chromium on the same computer, the page measures 277 to 284 for its own sum.

## Next to C

The same CoreMark kernel, in millions of instructions a second:

| | |
|---|---|
| mini-rv32ima, C, compiled to native code | 262 |
| BloodyLinux, Blood, compiled to WebAssembly | 245 |

## What made a difference

Each instruction is taken apart once and remembered (`core/decode.blood`), instead of every time it runs.

| | Without | With |
|---|---|---|
| CoreMark | 251 | 245 |
| Lua adding integers | 281 | 288 |
| Lua calling functions | 273 | 285 |
| Lua making strings | 108 | 198 |
| Lua floating point | 154 | 264 |
