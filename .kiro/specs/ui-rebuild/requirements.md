# UI Rebuild — Requirements

Supersedes the screen flow in the ghost-visuals ornamental spec. Backend, parser, and tests are unchanged. Only `public/` is rebuilt.

## Status: In progress
- [x] Screen 1 (Upload) — parchment intake with sideways smoke, candle flicker, and quill sway
- [x] Screen 2 (Ouija) — animation owned by `public/ghost-fx.js` (`GhostFX.spell`)
- [x] Screen 2 visual polish — sideways smoke, candle flicker, a centered name reveal, a contact heading, and reduced-motion support
- [x] Screen 3 (Terminal) — built; ghost cutout via `GhostFX.cutGhost()`
- [x] Ghost Codex identity, error summary, and cited chat carried through the whole session
- [x] `public/ghost-fx.js` — single-canvas Ouija engine + planchette/ghost cutout
- [x] `public/letterMap.json` — calibrated letter positions (from `ouija-fix/letterMap.json`)
- [ ] Calibration tool (`/calibrate.html`) — manual recalibration support

## Global rules
- Exactly one screen is visible at a time. Inactive screens use `display: none`.
- Each screen uses the viewport treatment defined in its requirements. No rounded card, no outer glow.
- No emoji anywhere in the UI or in ghost replies.
- Use IBM Plex Mono for headings, controls, canvas text, output, and calibration tools.
- Use the existing images in `public/assets/`. Do not create replacement artwork.

## Screen 1: Upload (`#screen-upload`)
- `upload.png` covers the viewport. Keep the title, subtitle, **Lay your logs here** drop zone, file chooser, paste textarea, **Summon** button, and three sample links inside the parchment.
- WHILE the upload screen is visible, THE SYSTEM SHALL carry distinct green wisps sideways across the foot of the image, flicker warm amber light over the four painted flames, and gently sway the quill feather around its join with the shaft. Keep the parchment and controls clear.
- On successful submit to `POST /api/seance`, the candles gutter and the screen fades to black before opening Screen 2.
- Loop the upload ambience at a moderate background level as soon as the browser allows audio. Resume it when returning to the upload screen or restoring it from browser history. Fade it out on departure before the planchette moves.
- WHEN reduced motion is enabled, THE SYSTEM SHALL hold the smoke, candlelight, and quill still and open Screen 2 without the gutter and fade.
- On error, stays on Screen 1 and shows the message.

## Screen 2: Ouija (`#screen-ouija`)
- The stage contains a **Contacting a spirit** heading centered near the top above the canvas. The Ouija screen advances automatically after the reveal and GOODBYE hold.
- All animation content (board, planchette, magnifier, name banner) is mounted and unmounted by `GhostFX.spell(ouijaStage, ghostName)`.
- `GhostFX.spell` draws on a single fixed viewport canvas at z-index 50. The artwork covers the viewport edge to edge, preserving its aspect ratio and cropping excess evenly.
- **letterMap.json** holds calibrated `{x, y}` percentages for A–Z, 0–9, YES, NO, GOODBYE.
  - If the file is missing or the fetch fails, spell() rejects and the app should show a calibration error.
- The planchette's solid black border is removed by an edge flood-fill (`cutPlanchette`); dark wood interior is preserved.
- The lens centre (not image centre) travels to each letter. Constants: `SIZE=0.24`, `LENS_X=0.493`, `LENS_Y=0.47`, `LENS_R=0.165`.
- **Magnifier**: the circular lens shows the board at 1.2× zoom with a defined gold rim. Soft reflections stay near the edge so the active character stays legible.
- **Timing**: travel 1,100 ms and hold 700 ms per letter, scaled together to cap the spelling sequence at 14 seconds. Each letter joins the name banner after its hold.
- Play the glass slide only while the planchette travels, including its final move to GOODBYE. Stop at each hold and on interruption. Reduced-motion placement is silent.
- **Name banner**: warm ivory IBM Plex Mono on a dark backing centered horizontally and vertically in the viewport. The heading and name share the font family, weight, color, and relative letter spacing. Size the backing for the full name first so it stays stable as letters appear. Keep the moving lens in front of it.
- Spell the `ghostName` returned by the session API. For a classified crash, this is the primary error's canonical Codex identity.
- WHILE the board is visible, THE SYSTEM SHALL use the same sideways green smoke as the upload screen along the foot of the board and keep the central lettering readable. Wisps move and fade with elapsed time. Amber candle flicker stays aligned with the painted flames.
- WHEN the final character has been revealed, THE SYSTEM SHALL move the lens to GOODBYE, fit the planchette within the lower edge while keeping the lens on target, continue the atmosphere through the 1.5 s hold, then remove the canvas.
- WHEN reduced motion is enabled, THE SYSTEM SHALL hold the smoke and candlelight still and place the lens directly on each calibrated target.

## Transition (Screen 2 → Screen 3)
- Overlay fades to black (0.5 s).
- 300 ms static pause.
- CRT power-on: `clip-path: inset(49.5% 0 49.5% 0)` → `inset(0% 0 0% 0)` over 0.8 s, opacity 0 over 0.5 s (delayed 0.5 s).
- Play the CRT power-on cue once when the scanline appears. End the cue before enabling the terminal prompt.

## Screen 3: CRT terminal (`#screen-terminal`)
- Terminal stage is `position:fixed; inset:0` with `background-image: url(terminal.png); background-size: 100% 100%`. No letterboxing.
- Layout: flex row inside the stage.
  - **Text column** (flex 60%): ghost-name header, scrollable output `div`, fixed input row at bottom. Use IBM Plex Mono across the header, output, and prompt, with a shared size for input and output.
  - **Ghost column** (flex 35%): ghost `<img>` fills ~75% of stage height, vertically centred.
- The portrait appears when the terminal opens. The green `GhostFX.cutGhost()` image is the fallback for a missing body or idle frame.
- Green wisps glide sideways behind the CRT portrait and stay within the glass. Reduced motion holds the wisps still.
- Animated bodies use two registered frames with state-specific crossfades and screen blending. The portrait reacts to input, response latency, typed text, and mood. Reduced motion disables portrait float, glitch, and shake.
- Banshee, Wendigo, Poltergeist, and Wraith share the sprite-sheet loader in `public/ghostPortrait.js`. Each sheet registers its poses to a common eye position and fades the lower edge into the CRT mist.
- The primary Codex error selects the name and any dedicated body. Use the Wraith body for other Codex identities and unclassified crashes.
- To add a body, put aligned PNGs in `public/assets/<portrait>/` and set `portrait: "<portrait>"` on the relevant entries in `src/ghostCodex.ts`. Supply `idle.png`, `blink.png`, `listening.png`, `thinking.png`, `speakA.png`, `speakB.png`, `wail.png`, `sad.png`, and `confused.png`. Missing reaction frames use `idle.png`.
- The planchette never appears on this screen.

## On-demand chat
- Open the terminal with local contact, Codex evidence, and readiness messages. Request a ghost reply only when the user submits input.
- Loop the talk beep while the ghost's reply types. Stop at the end of the reply, on interruption, or when leaving the terminal.
- `autopsy` displays the parsed crash evidence on request. If a chat request fails, show available evidence for that session.

## Terminal commands
See `src/terminalCommands.ts` for the full command list (`help`, `autopsy`, `cause`, `line N`, `export`, `banish`). Anything else is forwarded to the ghost.

## Acceptance criteria
- Screenshots at 1920×1080 show no overlap between screens.
- At 1920×1080 and 1366×768, individual smoke wisps move visibly sideways on both screens, the upload feather sways, and the controls fit on the parchment without window scrolling.
- At 1920×1080 and 1366×768, spelling `PARCELGEIST` and `AISLE-9` puts each mapped character inside the magnifier. The revealed name is centered in the viewport and the contact heading stays near the top.
- At 1920×900 and 1440×1080, the board artwork reaches all four edges of the viewport. The lens and planchette share the board's crop and keep their alignment.
- The smoke drifts without visible bursts when wisps restart and continues through the GOODBYE hold. With reduced motion, the atmosphere stays static and the lens moves directly between characters.
- The ghost and planchette have no rectangular black backgrounds.
- After GOODBYE, the canvas unmounts and the terminal opens automatically.
