---
inclusion: always
---

# Visual language

- Candlelit Victorian occult meets 1980s CRT.
- Three separate screens: Upload (`#screen-upload`), Ouija (`#screen-ouija`), CRT terminal (`#screen-terminal`). Exactly one visible at a time (`display:none` for others).
- Follow the viewport treatment specified for each screen. No rounded cards, no outer glow.
- Use the images in `public/assets/` exactly as they are. Do not create replacement artwork.
  - `Candlelit Antique Ouija Board.png` — Ouija board background
  - `Ornate Antique Ouija Planchette.png` — moving planchette (black bg removed by GhostFX.cutPlanchette)
  - `Haunted Brass CRT with Teal Mist.png` — terminal screen background (100% × 100%, not object-fit)
  - `Lunging Neon Ectoplasm Ghost.png` — ghost beside terminal text (black bg removed by GhostFX.cutGhost)
- IBM Plex Mono is the shared typeface for app screens, the canvas, and the calibration tools. Use size and weight for hierarchy.
- No emoji anywhere in the UI.

## Screen 1 — Upload
- Fill the viewport with the candlelit desk and keep the controls on the parchment.
- Make the two layers of green smoke and the four independently flickering amber glows easy to see. Keep both effects clear of the text and static for reduced motion.
- Use the title, subtitle, **Lay your logs here** drop zone, paste textarea, **Summon** button, and three sample links.

## Screen 2 — Ouija
- Ouija animation entirely owned by `public/ghost-fx.js` (`GhostFX.spell(container, ghostName)`).
- `GhostFX` draws the board, atmosphere, planchette, and name on one fixed viewport canvas at z-index 50. Preserve the artwork's aspect ratio and crop evenly to fill the viewport edge to edge.
- Letter positions come from `public/letterMap.json` (calibrated; never guessed).
- Planchette black background removed by flood-fill from edges (dark interior wood preserved).
- The gold-rimmed magnifier shows the board at 1.2×. Keep the lens center clear so the active character reads at a glance.
- Set the revealed name in ivory IBM Plex Mono on a dark backing at the viewport center. Place **Contacting a spirit** near the top and keep the lens in front of the name.
- Blend green smoke softly into the board's lower edges. Keep the center clear and hold the atmosphere still for reduced motion.
- Keep Skip outside the canvas at z-index ≥ 60, with high-contrast text and visible keyboard focus. Wire it to `GhostFX.skip()`.
- LLM analysis pre-fetched while Screen 2 plays so it is ready on arrival at Screen 3.

## Transition (Screen 2 → Screen 3)
- Candle flicker fade to black (0.5 s), 300 ms static pause, CRT power-on from a horizontal clip-path (0.8 s expand + 0.5 s fade-out).

## Screen 3 — CRT Terminal
- Terminal stage: `position:fixed; inset:0`; `background-size: 100% 100%` (CRT image covers full window, no letterboxing).
- Text column: left 60%, scrollable `<div>`, input fixed at bottom.
- Ghost column: right 35%, ghost `<img>` fills ~75% of stage height, vertically centred.
- Ghost image: `mix-blend-mode: screen`; no `filter`, no `box-shadow`, no background colour.
- No parent of the ghost `<img>` may set `transform`, `opacity`, `filter`, or non-auto `z-index` — these create isolated stacking contexts that break `mix-blend-mode: screen`.
- Planchette never appears on the terminal screen.
