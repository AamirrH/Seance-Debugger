# Ornamental Spec: Terminal Ghost Debugger

Priority: **P0** = must ship, **P1** = only if all P0 work is done.
Visual language: candlelit Victorian occult meets 1980s CRT.

## Assets (already generated, in `public/assets/`)
| File | Use |
|---|---|
| `board.png` | Ouija board screen |
| `planchette.png` | Moving planchette |
| `terminal.png` | Terminal screen background |
| `ghost.png` | Ghost beside the terminal text |

- THE SYSTEM SHALL use these files for all primary visuals. Do not generate, redraw or replace them with CSS, SVG or placeholders.
- Inspect the folder first. IF filenames differ from the table, THEN map them by content and report the mapping.
- IF `planchette.png` has a solid black background, THEN produce a transparent copy and keep the original.
- Read each image's real dimensions. IF the aspect ratio is not 16:9 for a background, THEN use that image's ratio for its stage so nothing stretches.

## Screen flow
`INTAKE -> SUMMONING -> SPELLING -> TRANSITION -> TERMINAL`

An error returns to `INTAKE` with a message. `banish` returns from `TERMINAL` to `INTAKE`.

## O1. Stage and layout (P0)
- The rebuilt Ouija screen uses the viewport sizing in the [Screen 2 requirements](../ui-rebuild/requirements.md#screen-2-ouija-screen-ouija).
- The stage keeps the background image's ratio (target 16:9), scales to the window and letterboxes in black.
- All positions are stored as percentages of the stage.
- Desktop only.

## O2. Intake and summoning (P0)
- The board fills the screen. A drop zone labelled **Bury a crash** sits in the empty center, with paste and sample options.
- WHEN a crash is submitted, THE SYSTEM SHALL fade the drop zone, dim the board and fade in the planchette while the API call runs.
- IF the call is still running, THEN the planchette drifts in slow circles.

## O3. Planchette animation (P0)
- The rebuilt UI follows the [Screen 2 requirements](../ui-rebuild/requirements.md#screen-2-ouija-screen-ouija) for timing, atmosphere, controls, and the name display.
- `letterMap.json` holds the `{x, y}` percentage of every letter and digit on the board.
- A calibration mode (`?calibrate=1`) records positions by clicking each character in order and outputs the JSON.
- The glass lens, not the image center, SHALL land on the target. Store the lens offset as a setting.
- Movement uses `requestAnimationFrame` along a curved (quadratic Bezier) path with ease-in-out.
- Timing: travel 450 ms, hold 300 ms with the letter glowing. Scale timing so any name finishes within 10 seconds.
- Tilt up to 8 degrees in the direction of travel, with a slight idle wobble.
- For a repeated letter, lift away and return.
- For a space or hyphen, pause and add it to the name without moving.
- Each visited letter appears in a name banner. After the last one, the planchette moves to GOODBYE.
- A **Skip** button (or Esc) jumps to the transition.
- IF the user prefers reduced motion, THEN letters light up in turn without travel.

## O4. Transition (P0)
Candles flicker out, a 600 ms static glitch plays, then the CRT powers on from a horizontal line. Total under 2 seconds.

## O5. Terminal and ghost (P0)
- `terminal.png` is the background. Text stays within the left 62% and scrolls.
- Font: VT323 or IBM Plex Mono. Phosphor teal-green; citations in amber.
- `ghost.png` sits on the right with `mix-blend-mode: screen` and floats slowly.
- Ghost replies type out at about 20 ms per character; any key completes the text.
- While waiting, show `the spirit is gathering...` with a blinking cursor.
- Clicking a citation opens the log lines in a parchment-style panel.
- Invalid citations appear struck through with the label `unverified`.

## O6. Atmosphere (P0, keep light)
CSS candle flicker, drifting mist, scanlines and vignette. Text must stay readable.

## O7. Extras (P1)
- Sound: planchette scrape, whisper, CRT hum, with a mute button (off until the first click).
- Ghost glitches harder when citing the root cause.
- Death certificate styled as parchment.

## Interface with the functional spec
- Inputs: `ghostName`, `answer`, `citations`, `invalidCitations`, and numbered lines.
- Animation code exposes `spell(name): Promise<void>` and `transitionToTerminal(): Promise<void>`.
- Animation code never calls the LLM or parses logs.
- All of it can be built against a mock response before the backend exists.

## Acceptance checks
- Spelling `PARCELGEIST` and `AISLE-9` lands the lens on every character.
- Alignment holds at 1920x1080 and 1366x768.
- Skip works at any point without leaving a stuck animation.
