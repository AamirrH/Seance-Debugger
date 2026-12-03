# UI Rebuild Spec: Three Separate Screens

This replaces the screen flow and layout in the ornamental spec (O1-O5). Keep the existing parser, API and tests. Rebuild only the frontend in `public/`.

## Global rules
- Exactly one screen is visible at a time. Inactive screens use `display: none`.
- Each screen fills the viewport with one 16:9 stage, letterboxed in black. No rounded card, no outer glow.
- No emoji anywhere in the UI or in ghost replies.
- Fonts: Cinzel for headings, IBM Plex Mono for body and terminal text.
- Use the existing images in `public/assets/`. Do not create replacement artwork.

## Screen 1: Upload (`#screen-upload`)
- Plain near-black background with faint mist. NO Ouija board, planchette or ghost.
- Centered: title, one drop zone (**Bury a crash**), a paste textarea, a **Summon** button and 3 small sample links.
- On submit, call `POST /api/seance`, show a short loading line, then fade to black and open Screen 2.
- On error, stay here and show the message.

## Screen 2: Ouija (`#screen-ouija`)
- Only `board.png`, the planchette, the name banner and a Skip button. No upload controls and no text over the letters.
- The board is bright and fully readable.
- Letter positions come from `letterMap.json`, recorded with `?calibrate=1`. Never guess them. If the file is missing, show a message asking to calibrate.
- The planchette must have a transparent background. If `planchette.png` is opaque, create `planchette-cut.png` with everything outside the wooden shape removed.
- The lens center travels along a curved eased path to each letter of `ghostName`: travel 600 ms, hold 500 ms, scaled so the whole name takes at most 10 s.
- **Magnifier:** a circular element over the lens showing `board.png` at 1.8x, with its background position computed so the current letter is centered. It updates every animation frame, with a glass highlight and a gold rim.
- Each letter appears in the banner after its hold. Then move to GOODBYE, show the full name for 1.5 s and transition.

## Transition
Candle flicker to black, 600 ms static, then the CRT powers on from a horizontal line.

## Screen 3: CRT terminal (`#screen-terminal`)
- `terminal.png` covers the WHOLE stage. Text and ghost sit inside its screen area.
- Text column: left 60%, scrollable, input fixed at the bottom.
- Ghost column: right 35%, `ghost.png` large (about 75% of stage height) and vertically centered.
- The ghost has no visible black box. Use `mix-blend-mode: screen` and make sure no parent between the ghost and the background creates an isolated stacking context (transform, opacity, filter or z-index). Animate the ghost image itself.
- The planchette never appears on this screen.

## In-depth analysis on arrival
- Request it with `POST /api/seance/{sessionId}/ask` while Screen 2 is still spelling, so it is ready on arrival.
- The ghost types it in first person with these sections:
  1. Who I was
  2. My final moments (timeline)
  3. What killed me (root cause)
  4. The evidence (cited lines)
  5. How to stop it happening again (concrete fix)
  6. What I cannot remember (missing evidence)
- Every claim cites lines. Raise the model's output token limit so the reply is not cut off.
- Then the user asks follow-up questions.
- IF the LLM fails, show the same sections from the parsed autopsy and offer retry.

## Done when
- Screenshots of all three screens at 1920x1080 show no overlap between screens.
- Spelling `MLGEIST` puts each letter inside the magnifier.
- The ghost and planchette have no rectangular backgrounds.
