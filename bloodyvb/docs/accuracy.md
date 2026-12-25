# Accuracy

There is no large set of hardware tests for the Virtual Boy, so this was compared with Mednafen, the emulator with the longest record on the commercial games.

## Instructions

`tests/cpu.mjs` runs 20,000 random instructions, one at a time, and compares every register, the flags, exceptions and all of work RAM. All agree, apart from the bit searches described below. The operands lean towards awkward values: zero, denormals, infinities, the largest and smallest numbers.

Mednafen goes wrong when a downward bit search crosses into the next word, so searches are checked against a ten-line model in the test instead.

The homebrew Cycle Test measures how long instructions take with the machine's own timer. Every time it reports matches the documented one.

## Pictures

`tests/mednafen/screens.mjs` ran 60 homebrew ROM files and compared both eyes at five moments. 51 are identical, dot for dot. The other nine:

| ROM | Why it differs |
|---|---|
| Communication Workshop | Shows the link port's registers. Mednafen has no link port. |
| Daumenkinosaurier (older build) | Mednafen draws only the corners of the opening screen. |
| Chrono Trigger run demo | Has no start address, so the processor runs through 112 MB of nothing first. That takes a different time. |
| Doom VB (3 builds), Robonaut | Under 100 dots, for the first frames only: the games start at slightly different speeds. |
| Failed Experiment: Maximum Velocity | At a different point of its animation. |
| Cycle Test | Same screens, reached at a different moment. |

## Sound

The spectrum of 13 ROMs was compared over ten seconds. Eleven overlap by 90% or more, usually 5 to 15% louder here. The two that don't:

- **Bad Apple** plays samples from the timer interrupt. The timer here counts reload + 1 steps on a clock that never restarts, as in Red Viper and the Sacred Tech Scroll. Mednafen restarts the clock, so it plays at another speed.
- **Deathchase** is silent here and not in Mednafen. It changes waveforms while a channel is playing, which the hardware is documented to ignore. Red Viper follows that rule too; nobody here has checked a real machine.

## Where sources disagree

- **Bit searches** end one bit *before* the match in Mednafen and Red Viper, one bit after it in the Scroll. This follows the emulators.
- **Resetting and enabling drawing in one write** leaves it enabled. Bad Apple and Robonaut rely on it.
