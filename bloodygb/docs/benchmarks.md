# Benchmarks

One build per process, one core of an Intel Xeon at 2.1 GHz (a cloud machine), Node 22, Blood 0.0.22. "Real time" means 59.73 frames a second. Run-to-run noise is about ±3%.

## The whole machine

Tobu Tobu Girl Deluxe, 3000 frames with sound and picture, `node tests/bench.mjs`:

| Version | Game Boy | Game Boy Color |
|---|---|---|
| First version, one step per line | 140× | 143× |
| Dot-accurate graphics (now) | 131× (0.128 ms a frame) | 129× (0.129 ms a frame) |

The accurate version costs about 8%, because a line is only simulated dot by dot when the game touches it. It passes 1,635 more Gambatte tests than the first version. In Chromium on the same machine the site measures 133× to 135×.

## CPU alone: Blood against C

The same instruction core, generated once as Blood and once as C (clang 18 -O3), both to WebAssembly. Details in [cpu.md](cpu.md).

| | Tight loop | Mixed code |
|---|---|---|
| Blood | 352× | 89× |
| C | 416× | 114× |

So Blood lands at 78 to 85% of clang's speed here, with bounds checks on.
