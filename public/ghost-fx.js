/**
 * ghost-fx.js
 *
 * GhostFX.spell(container, ghostName)
 *   Mounts the full Ouija animation (board + planchette + magnifier + banner)
 *   into `container`, reads letterMap.json, and returns a Promise that resolves
 *   when the animation finishes (or is skipped).
 *
 * GhostFX.skip()
 *   Cuts the current spell short.
 *
 * GhostFX.cutGhost()
 *   Loads the ghost PNG, removes near-black pixels via canvas, and returns a
 *   data-URL with a transparent background. Cached after first call.
 *
 * GhostFX.cutPlanchette()
 *   Same treatment for the planchette PNG.
 */

const GhostFX = (() => {
  "use strict";

  // ── paths ──────────────────────────────────────────────────────────────────
  const BOARD_SRC      = "/assets/Candlelit Antique Ouija Board.png";
  const PLANCHETTE_SRC = "/assets/Ornate Antique Ouija Planchette.png";
  const GHOST_SRC      = "/assets/Lunging Neon Ectoplasm Ghost.png";
  const LETTER_MAP_URL = "/letterMap.json";

  // ── cache ──────────────────────────────────────────────────────────────────
  let _ghostDataURL      = null;
  let _planchetteDataURL = null;
  let _letterMap         = null;
  let _skipFlag          = false;

  // ══════════════════════════════════════════════════════════════════════════
  // CANVAS BACKGROUND REMOVAL
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Load an image and erase every pixel whose luminance is below `threshold`
   * (0–255). Returns a data-URL of the processed PNG.
   */
  async function removeBlackBackground(src, threshold = 40) {
    const img = await loadImage(src);

    const canvas = document.createElement("canvas");
    canvas.width  = img.naturalWidth;
    canvas.height = img.naturalHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);

    const id   = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = id.data;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // perceived luminance
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < threshold) {
        data[i + 3] = 0; // fully transparent
      } else if (lum < threshold * 2.5) {
        // soft fade-out in the near-black fringe
        data[i + 3] = Math.round(255 * ((lum - threshold) / (threshold * 1.5)));
      }
    }

    ctx.putImageData(id, 0, 0);
    return canvas.toDataURL("image/png");
  }

  async function cutGhost() {
    if (!_ghostDataURL) _ghostDataURL = await removeBlackBackground(GHOST_SRC, 35);
    return _ghostDataURL;
  }

  async function cutPlanchette() {
    if (!_planchetteDataURL) _planchetteDataURL = await removeBlackBackground(PLANCHETTE_SRC, 30);
    return _planchetteDataURL;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LETTER MAP
  // ══════════════════════════════════════════════════════════════════════════

  async function loadLetterMap() {
    if (_letterMap) return _letterMap;
    const res = await fetch(LETTER_MAP_URL);
    if (!res.ok) throw new Error("letterMap.json not found — run calibration first.");
    _letterMap = await res.json();
    return _letterMap;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SPELL — main Ouija animation
  // ══════════════════════════════════════════════════════════════════════════

  function skip() { _skipFlag = true; }

  /**
   * @param {HTMLElement} container   element to mount the animation into
   * @param {string}      ghostName   e.g. "PARCELGEIST"
   * @returns {Promise<void>}         resolves when animation ends or is skipped
   */
  async function spell(container, ghostName) {
    _skipFlag = false;

    // Load assets in parallel
    const [letterMap, planchetteDataURL] = await Promise.all([
      loadLetterMap(),
      cutPlanchette(),
    ]);

    // ── Build DOM ────────────────────────────────────────────────────────────
    const root = document.createElement("div");
    root.style.cssText = `
      position: absolute; inset: 0;
      pointer-events: none;
      overflow: hidden;
    `;

    // Board
    const board = document.createElement("img");
    board.src = BOARD_SRC;
    board.style.cssText = `
      position: absolute; inset: 0;
      width: 100%; height: 100%;
      object-fit: contain;
      display: block;
    `;
    root.appendChild(board);

    // Name banner
    const banner = document.createElement("div");
    banner.style.cssText = `
      position: absolute;
      top: 4%; left: 50%;
      transform: translateX(-50%);
      font-family: 'Cinzel', serif;
      font-size: clamp(1.4rem, 3.5vw, 2.4rem);
      font-weight: 700;
      color: #d4af37;
      letter-spacing: 0.25em;
      text-shadow: 0 0 10px rgba(212,175,55,0.9), 0 0 30px rgba(212,175,55,0.5), 0 2px 4px rgba(0,0,0,0.9);
      white-space: nowrap;
      pointer-events: none;
    `;
    root.appendChild(banner);

    // Planchette (positioned via left/top %)
    const planchetteEl = document.createElement("img");
    planchetteEl.src = planchetteDataURL;
    planchetteEl.style.cssText = `
      position: absolute;
      width: 11%;
      height: auto;
      transform: translate(-50%, -60%);
      pointer-events: none;
      filter: drop-shadow(0 8px 24px rgba(0,0,0,0.85));
      will-change: left, top;
    `;
    root.appendChild(planchetteEl);

    // Magnifier — absolute child positioned relative to root (not planchette)
    const mag = document.createElement("div");
    mag.style.cssText = `
      position: absolute;
      border-radius: 50%;
      border: 3px solid #d4af37;
      box-shadow: 0 0 0 1px rgba(212,175,55,0.3), 0 0 18px rgba(212,175,55,0.7);
      overflow: hidden;
      pointer-events: none;
      background-image: url('${BOARD_SRC}');
      background-repeat: no-repeat;
      will-change: left, top, background-position;
    `;
    // Glass glint
    const glint = document.createElement("div");
    glint.style.cssText = `
      position: absolute; top: 10%; left: 18%; width: 32%; height: 32%;
      background: radial-gradient(circle, rgba(255,255,255,0.45) 0%, transparent 70%);
      border-radius: 50%; pointer-events: none; z-index: 2;
    `;
    // Amber tint
    const tint = document.createElement("div");
    tint.style.cssText = `
      position: absolute; inset: 0;
      background: rgba(180,130,40,0.07);
      border-radius: 50%; pointer-events: none; z-index: 1;
    `;
    mag.appendChild(tint);
    mag.appendChild(glint);
    root.appendChild(mag);

    container.appendChild(root);

    // ── Size magnifier once board has loaded ─────────────────────────────────
    await waitForImage(board);

    function getStageRect() {
      return container.getBoundingClientRect();
    }

    function sizeMag() {
      const sr  = getStageRect();
      const px  = Math.round(sr.width * 0.068);
      mag.style.width  = px + "px";
      mag.style.height = px + "px";
    }
    sizeMag();

    // ── Position helpers ─────────────────────────────────────────────────────
    // letterMap coords are % of the board image area.
    // The board image uses object-fit: contain inside the stage — it may be
    // letterboxed. We compute the actual rendered rect of the board image.

    function getBoardRenderedRect() {
      const sr    = getStageRect();
      const sw    = sr.width;
      const sh    = sr.height;
      // Board natural size ≈ 16:9; stage is also set to 16:9 by CSS,
      // so the board fills the stage exactly. Fallback: compute from naturalWidth.
      const bNatW = board.naturalWidth  || sw;
      const bNatH = board.naturalHeight || sh;
      const bAR   = bNatW / bNatH;
      const sAR   = sw / sh;

      let bw, bh, bx, by;
      if (sAR >= bAR) {
        // stage wider: letterbox on sides
        bh = sh; bw = sh * bAR;
        bx = (sw - bw) / 2; by = 0;
      } else {
        // stage taller: letterbox on top/bottom
        bw = sw; bh = sw / bAR;
        bx = 0; by = (sh - bh) / 2;
      }
      return { bx, by, bw, bh };
    }

    function letterPxPos(xPct, yPct) {
      const { bx, by, bw, bh } = getBoardRenderedRect();
      return {
        px: bx + (xPct / 100) * bw,
        py: by + (yPct / 100) * bh,
      };
    }

    // Set planchette position (% of stage)
    function movePlanchette(xPct, yPct, instant) {
      if (instant) {
        planchetteEl.style.transition = "none";
      } else {
        planchetteEl.style.transition =
          "left 0.6s cubic-bezier(0.45,0.05,0.55,0.95), top 0.6s cubic-bezier(0.45,0.05,0.55,0.95)";
      }
      const { bx, by, bw, bh } = getBoardRenderedRect();
      const sr = getStageRect();
      // Convert board-% to stage-%
      const stagePctX = ((bx + (xPct / 100) * bw) / sr.width)  * 100;
      const stagePctY = ((by + (yPct / 100) * bh) / sr.height) * 100;
      planchetteEl.style.left = stagePctX + "%";
      planchetteEl.style.top  = stagePctY + "%";
    }

    // Update magnifier background-position every rAF frame
    let rafId = null;
    function startMagLoop() {
      function frame() {
        const sr     = getStageRect();
        const magRect = mag.getBoundingClientRect();
        const magW   = magRect.width;
        const magH   = magRect.height;

        // Current planchette position (stage-relative px, lens = 60% down)
        const pRect  = planchetteEl.getBoundingClientRect();
        const lensX  = pRect.left - sr.left + pRect.width  * 0.50;
        const lensY  = pRect.top  - sr.top  + pRect.height * 0.60;

        // Position the mag element centred on the lens
        mag.style.left = (lensX - magW / 2) + "px";
        mag.style.top  = (lensY - magH / 2) + "px";

        // Board bg: zoom 1.8×, position so that (lensX,lensY) is centre of circle
        const zoom = 1.8;
        const bgW  = sr.width  * zoom;
        const bgH  = sr.height * zoom;
        const bpX  = -(lensX * zoom - magW / 2);
        const bpY  = -(lensY * zoom - magH / 2);

        mag.style.backgroundSize     = bgW + "px " + bgH + "px";
        mag.style.backgroundPosition = bpX + "px " + bpY + "px";

        rafId = requestAnimationFrame(frame);
      }
      rafId = requestAnimationFrame(frame);
    }
    function stopMagLoop() {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    }

    // ── Build letter spans in banner ─────────────────────────────────────────
    const name    = ghostName.toUpperCase().replace(/[^A-Z0-9 \-]/g, "");
    const letters = [...name]; // individual chars

    for (const ch of letters) {
      const span = document.createElement("span");
      span.textContent        = ch === " " ? "\u00a0" : ch;
      span.dataset.ch         = ch;
      span.style.cssText      = `
        display: inline-block;
        opacity: 0;
        transform: translateY(6px) scale(0.8);
        transition: opacity 0.25s ease, transform 0.25s ease;
      `;
      banner.appendChild(span);
    }

    // ── Timing ───────────────────────────────────────────────────────────────
    const sequence  = [...letters, "GOODBYE"];
    const travelMs  = 600;
    const holdMs    = 500;
    const perLetter = travelMs + holdMs;
    const totalMs   = perLetter * sequence.length;
    const sc        = totalMs > 10000 ? 10000 / totalMs : 1;
    const travel    = Math.round(travelMs * sc);
    const hold      = Math.round(holdMs   * sc);

    // Start planchette at board centre
    movePlanchette(50, 50, true);
    startMagLoop();

    // ── Animate each letter ──────────────────────────────────────────────────
    for (let i = 0; i < sequence.length; i++) {
      if (_skipFlag) break;

      const ch  = sequence[i];
      const pos = letterMap[ch];

      if (pos) {
        movePlanchette(pos.x, pos.y, false);
        await sleep(travel);
      }

      await sleep(hold);
      if (_skipFlag) break;

      if (ch !== "GOODBYE") {
        // Reveal this letter in the banner
        const spans = banner.querySelectorAll(`span`);
        // Find first unrevealed span matching this char
        let idx = 0;
        for (let k = 0; k < i; k++) {
          if (sequence[k] !== "GOODBYE") idx++;
        }
        const span = spans[idx];
        if (span) {
          span.style.opacity   = "1";
          span.style.transform = "translateY(0) scale(1)";
        }
      } else {
        // Hold on GOODBYE briefly
        await sleep(1500);
      }
    }

    stopMagLoop();

    if (_skipFlag) {
      // Instant-reveal all
      banner.querySelectorAll("span").forEach(s => {
        s.style.opacity   = "1";
        s.style.transform = "translateY(0) scale(1)";
        s.style.transition = "none";
      });
      await sleep(300);
    }

    // Clean up mounted DOM
    root.remove();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload  = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to load " + src));
      img.src = src;
    });
  }

  function waitForImage(imgEl) {
    if (imgEl.complete && imgEl.naturalWidth) return Promise.resolve();
    return new Promise(resolve => {
      imgEl.addEventListener("load", resolve, { once: true });
      imgEl.addEventListener("error", resolve, { once: true });
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC API
  // ══════════════════════════════════════════════════════════════════════════

  return { spell, skip, cutGhost, cutPlanchette };
})();
