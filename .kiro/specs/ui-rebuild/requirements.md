# UI Rebuild — Requirements

Supersedes the screen flow in the ghost-visuals ornamental spec. Backend, parser, and tests are unchanged. Only `public/` is rebuilt.

## Status: In progress
- [x] Screen 1 (Upload) — built in `public/index-new.html` + `public/app-new.js`
- [x] Screen 2 (Ouija) — animation owned by `public/ghost-fx.js` (`GhostFX.spell`)
- [x] Screen 3 (Terminal) — built; ghost cutout via `GhostFX.cutGhost()`
- [x] `public/ghost-fx.js` — single-canvas Ouija engine + planchette/ghost cutout
- [x] `public/letterMap.json` — calibrated letter positions (from `ouija-fix/letterMap.json`)
- [ ] Screen 1 visual polish (currently functional but plain)
- [ ] Calibration tool (`/calibrate.html`) — manual recalibration support

## Global rules
- Exactly one screen is visible at a time. Inactive screens use `display: none`.
- Each screen fills the viewport with one 16:9 stage, letterboxed in black. No rounded card, no outer glow.
- No emoji anywhere in the UI or in ghost replies.
- Fonts: Cinzel for headings, IBM Plex Mono for body and terminal text.
- Use the existing images in `public/assets/`. Do not create replacement artwork.

## Screen 1: Upload (`#screen-upload`)
- Plain near-black background with faint radial-gradient mist. NO Ouija board, planchette or ghost.
- Centered: title ("Terminal Ghost Debugger"), one drop zone labelled **Bury a crash**, a paste textarea, a **Summon** button, and 3 small sample links.
- On submit, calls `POST /api/seance`, shows a short loading line, then fades to black and opens Screen 2.
- On error, stays on Screen 1 and shows the message.

## Screen 2: Ouija (`#screen-ouija`)
- The HTML contains only the stage `div` and a **Skip** button (z-index ≥ 60).
- All animation content (board, planchette, magnifier, name banner) is mounted and unmounted by `GhostFX.spell(ouijaStage, ghostName)`.
- `GhostFX.spell` draws on a single `<canvas>` (position:fixed, 100vw×100vh, z-index 50) so the magnifier cannot drift.
- **letterMap.json** holds calibrated `{x, y}` percentages for A–Z, 0–9, YES, NO, GOODBYE.
  - If the file is missing or the fetch fails, spell() rejects and the app should show a calibration error.
- The planchette's solid black border is removed by an edge flood-fill (`cutPlanchette`); dark wood interior is preserved.
- The lens centre (not image centre) travels to each letter. Constants: `SIZE=0.24`, `LENS_X=0.493`, `LENS_Y=0.47`, `LENS_R=0.165`.
- **Magnifier**: circular canvas clip around the lens; board drawn at `ZOOM=1.8×`; gold `#c9a24a` rim; radial glass shine.
- **Timing**: travel 600 ms, hold 500 ms per letter; whole name ≤ 10 s via scale factor `k = min(1, 9000 / (chars.length × 1100))`.
- Each letter appended to the name banner (Cinzel, `#ffd77a`, canvas y=58%) after its hold.
- After all letters, planchette travels to GOODBYE, holds 1.5 s, canvas is removed.
- **Skip** button calls `GhostFX.skip()`; animation finishes the current tick and exits.
- LLM in-depth analysis is pre-fetched (`prefetchAnalysis()`) while Screen 2 plays.

## Transition (Screen 2 → Screen 3)
- Overlay fades to black (0.5 s).
- 300 ms static pause.
- CRT power-on: `clip-path: inset(49.5% 0 49.5% 0)` → `inset(0% 0 0% 0)` over 0.8 s, opacity 0 over 0.5 s (delayed 0.5 s).

## Screen 3: CRT terminal (`#screen-terminal`)
- Terminal stage is `position:fixed; inset:0` with `background-image: url(terminal.png); background-size: 100% 100%`. No letterboxing.
- Layout: flex row inside the stage.
  - **Text column** (flex 60%): header (ghost name + service name), scrollable output `div`, fixed input row at bottom.
  - **Ghost column** (flex 35%): ghost `<img>` fills ~75% of stage height, vertically centred.
- Ghost `<img>` src is replaced with the data-URL from `await GhostFX.cutGhost()` before the terminal is shown.
- Ghost styles: `mix-blend-mode: screen`; no `filter`, no `box-shadow`, no background. No parent with `transform`, `opacity`, `filter`, or non-auto `z-index`.
- The planchette never appears on this screen.

## In-depth analysis on arrival
- Pre-fetched during Screen 2 via `POST /api/seance/{sessionId}/ask`.
- Prompt asks for first-person analysis in exactly these six sections:
  1. Who I was
  2. My final moments (timeline)
  3. What killed me (root cause)
  4. The evidence (cited lines)
  5. How to stop it happening again (concrete fix)
  6. What I cannot remember (missing evidence)
- Token limit raised to ≥ 2048 so the reply is never cut off.
- If LLM fails, show the same sections from the parsed autopsy and offer `retry`.

## Terminal commands
See `src/terminalCommands.ts` for the full command list (`help`, `autopsy`, `cause`, `line N`, `export`, `banish`). Anything else is forwarded to the ghost.

## Acceptance criteria
- Screenshots at 1920×1080 show no overlap between screens.
- Spelling `MLGEIST` puts each letter inside the magnifier.
- The ghost and planchette have no rectangular black backgrounds.
- Skip works at any point without leaving a stuck animation.
