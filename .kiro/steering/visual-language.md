---
inclusion: always
---

# Visual language

- Candlelit Victorian occult meets 1980s CRT.
- Three separate screens: Upload (`#screen-upload`), Ouija (`#screen-ouija`), CRT terminal (`#screen-terminal`). Exactly one visible at a time (`display:none` for others).
- Each screen fills the viewport as a 16:9 stage letterboxed in black. No rounded cards, no outer glow.
- Use the images in `public/assets/` exactly as they are. Do not create replacement artwork.
  - `Candlelit Antique Ouija Board.png` — Ouija board background
  - `Ornate Antique Ouija Planchette.png` — moving planchette (black bg removed by GhostFX.cutPlanchette)
  - `Haunted Brass CRT with Teal Mist.png` — terminal screen background (100% × 100%, not object-fit)
  - `Lunging Neon Ectoplasm Ghost.png` — ghost beside terminal text (black bg removed by GhostFX.cutGhost)
- Fonts: Cinzel for headings, IBM Plex Mono for body and terminal text.
- No emoji anywhere in the UI.

## Screen 1 — Upload
- Near-black background with faint radial-gradient mist. No board, no planchette, no ghost.
- Contents: title, drop zone ("Bury a crash"), paste textarea, Summon button, 3 sample links.

## Screen 2 — Ouija
- Ouija animation entirely owned by `public/ghost-fx.js` (`GhostFX.spell(container, ghostName)`).
- `GhostFX` draws everything on a single `<canvas>` (position:fixed, 100vw × 100vh, z-index 50).
- Letter positions come from `public/letterMap.json` (calibrated; never guessed).
- Planchette black background removed by flood-fill from edges (dark interior wood preserved).
- Magnifier: circular region at the lens centre showing board at ZOOM 1.8×; gold `#c9a24a` rim; glass shine.
- Name banner rendered in Cinzel `#ffd77a` at canvas y=58%.
- Skip button lives outside the canvas at z-index ≥ 60; wired to `GhostFX.skip()`.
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
