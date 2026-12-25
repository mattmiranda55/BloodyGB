# Bloody Machines

Whole computers built in [Blood](https://blood-lang.org), running in the browser through WebAssembly.

| | Machine | State |
|---|---|---|
| [`bloodygb/`](bloodygb) | Game Boy and Game Boy Color | Working. About 130× real time |
| [`bloodyvb/`](bloodyvb) | Virtual Boy | Working. 20 to 70× real time. Tested on homebrew |
| [`bloodylinux/`](bloodylinux) | A RISC-V computer that runs Linux | In progress: the kernel image is still to come |

Each machine is its own folder with its own README, tests and benchmarks. They share one website.

## Put it online

[`site/`](site) is the whole website, already built: a front page and one page per machine. Copy it to any static host. There is no server code, every path is relative, and no special headers are needed. To try it locally:

```sh
python3 -m http.server -d site 8000
```

`site/shared/` holds what the pages have in common: screen, sound, saves, rewind, input and style.

## Build and test

```sh
sh tools/install-blood.sh      # Blood 0.0.22 into ~/.blood (it is pre-release, so the version matters)
sh bloodygb/tools/build.sh     # each of these compiles a core and copies it into site/
sh bloodyvb/tools/build.sh
sh bloodylinux/tools/build.sh
node tests/site.mjs            # uses the website in Chromium (needs playwright)
```

GitHub Actions builds everything and runs all the tests on every push. It doesn't deploy anything.

## Credits

See [site/THIRD-PARTY.txt](site/THIRD-PARTY.txt). Not affiliated with Nintendo or the Blood project.
