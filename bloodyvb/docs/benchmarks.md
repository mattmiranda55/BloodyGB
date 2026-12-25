# Benchmarks

One core of a 2.1 GHz server CPU, Node 22, 300 frames in, with nobody pressing anything. `node tests/bench.mjs game.vb`.

| ROM | Times real time | One frame |
|---|---|---|
| Dragon Chopper | 68 | 0.29 ms |
| VUEngine Platformer Demo | 50 | 0.40 ms |
| Bad Apple | 46 | 0.44 ms |
| Fishbone | 45 | 0.45 ms |
| Blox 2 | 42 | 0.47 ms |
| Cave Story | 40 | 0.50 ms |
| Elevated Speed | 26 | 0.76 ms |
| Doom VB | 21 | 0.97 ms |

A frame lasts 20 ms on the real machine.

## What made a difference

| Change | Doom VB | Fishbone | Cave Story |
|---|---|---|---|
| First working version | 9× | 12× | 13× |
| Skipping loops that only wait | 24× | 58× | 53× |

These two rows were measured without copying the picture out, so they are a little higher than the table above.
