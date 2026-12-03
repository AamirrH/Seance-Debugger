/**
 * ghost-fx.js
 *
 * Everything is drawn on one <canvas> so the magnifier cannot drift from the
 * planchette. Asset paths are relative to the server root (/assets/…).
 *
 * Public API  (window.GhostFX):
 *   spell(container, ghostName) → Promise<void>
 *     Mounts the Ouija animation inside `container`, resolves when done/skipped.
 *   skip()
 *     Short-circuits the current spell immediately.
 *   cutGhost(src?) → Promise<string>
 *     Returns a data-URL of the ghost PNG with the black background removed.
 *     Result is cached after the first call.
 */
(() => {
  "use strict";

  // ── Planchette tuning (fractions of their reference dimension) ─────────────
  // SIZE   : planchette width as a fraction of board canvas width
  // LENS_X : lens-centre x as a fraction of planchette image width
  // LENS_Y : lens-centre y as a fraction of planchette image height
  // LENS_R : lens radius  as a fraction of planchette image width
  // ZOOM   : how much the magnifier enlarges the board (1 = 1:1, 1.8 = spec value)
  const SIZE   = 0.24;
  const LENS_X = 0.493;
  const LENS_Y = 0.47;
  const LENS_R = 0.165;
  const ZOOM   = 1.8;

  // Asset paths served from the Express static root
  const BOARD_SRC      = "/assets/Candlelit Antique Ouija Board.png";
  const PLANCHETTE_SRC = "/assets/Ornate Antique Ouija Planchette.png";
  const GHOST_SRC      = "/assets/Lunging Neon Ectoplasm Ghost.png";
  const LETTER_MAP_URL = "/letterMap.json";

  let skipped       = false;
  let ghostDataURL  = null;   // cached after first cutGhost() call

  // ── Helpers ────────────────────────────────────────────────────────────────

  const load = src => new Promise((ok, fail) => {
    const img = new Image();
    img.onload  = () => ok(img);
    img.onerror = () => fail(new Error("Cannot load " + src));
    img.src = src;
  });

  function pixels(img) {
    const c = document.createElement("canvas");
    c.width  = img.naturalWidth;
    c.height = img.naturalHeight;
    const g  = c.getContext("2d");
    g.drawImage(img, 0, 0);
    return { c, g, d: g.getImageData(0, 0, c.width, c.height) };
  }

  // ── Planchette cutout ──────────────────────────────────────────────────────
  // Flood-fill from every edge pixel, erasing only the dark border connected to
  // the edge. Dark wood in the interior of the shape survives.

  function cutPlanchette(img, limit = 34) {
    const { c, g, d } = pixels(img);
    const w = c.width, h = c.height, p = d.data;
    const seen  = new Uint8Array(w * h);
    const stack = [];

    const push = i => {
      if (seen[i]) return;
      seen[i] = 1;
      const k = i * 4;
      if (p[k + 3] < 10 || Math.max(p[k], p[k + 1], p[k + 2]) < limit) {
        p[k + 3] = 0;
        stack.push(i);
      }
    };

    // Seed all four border rows
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }

    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (x > 0)           push(i - 1);
      if (x < w - 1)       push(i + 1);
      if (i >= w)          push(i - w);
      if (i < w * (h - 1)) push(i + w);
    }

    g.putImageData(d, 0, 0);
    return c;
  }

  // ── Ghost cutout ───────────────────────────────────────────────────────────
  // Brightness → opacity with an edge feather so no rectangle remains.

  async function cutGhost(src, floor) {
    if (ghostDataURL) return ghostDataURL;
    src   = src   || GHOST_SRC;
    floor = floor !== undefined ? floor : 28;

    const { c, g, d } = pixels(await load(src));
    const w = c.width, h = c.height, p = d.data;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k    = (y * w + x) * 4;
        const max  = Math.max(p[k], p[k + 1], p[k + 2]);
        const edge = Math.min(
          1,
          Math.min(x, w - 1 - x) / (w * 0.08),
          Math.min(y, h - 1 - y) / (h * 0.08)
        );
        const a = Math.max(0, Math.min(1, (max - floor) / 110));
        p[k + 3] = Math.min(p[k + 3], Math.round(255 * a * edge));
      }
    }

    g.putImageData(d, 0, 0);
    ghostDataURL = c.toDataURL("image/png");
    return ghostDataURL;
  }

  // ── Skip ───────────────────────────────────────────────────────────────────

  function skip() { skipped = true; }

  // ── Main spell animation ───────────────────────────────────────────────────

  async function spell(container, name) {
    skipped = false;

    // Load board image, raw planchette, and letter map in parallel
    const [board, raw, map] = await Promise.all([
      load(BOARD_SRC),
      load(PLANCHETTE_SRC),
      fetch(LETTER_MAP_URL).then(r => r.json()),
    ]);

    // Cut the planchette border
    const planchette = cutPlanchette(raw);

    // Canvas fills the viewport and covers the container
    const W = board.naturalWidth, H = board.naturalHeight;
    const cv = document.createElement("canvas");
    cv.width  = W;
    cv.height = H;
    cv.style.cssText = [
      "position:fixed", "inset:0", "width:100vw", "height:100vh",
      "object-fit:cover", "z-index:50", "background:#000",
    ].join(";");
    container.appendChild(cv);

    const g  = cv.getContext("2d");
    const pw = W * SIZE;
    const ph = pw * planchette.height / planchette.width;
    const r  = pw * LENS_R;

    // Convert letter-map % to canvas pixels
    const at = ch => ({ x: map[ch].x / 100 * W, y: map[ch].y / 100 * H });

    let pos    = { x: W * 0.5, y: H * 0.55 };
    let shown  = "";

    // ── Draw one frame ─────────────────────────────────────────────────────
    function draw(tilt = 0, lift = 0) {
      // Board background
      g.drawImage(board, 0, 0, W, H);

      // Planchette (with drop shadow and tilt)
      const s = 1 + lift * 0.08;
      g.save();
      g.translate(pos.x, pos.y);
      g.rotate(tilt);
      g.scale(s, s);
      g.shadowColor   = "rgba(0,0,0,.75)";
      g.shadowBlur    = 30;
      g.shadowOffsetY = 14 + lift * 30;
      g.drawImage(planchette, -pw * LENS_X, -ph * LENS_Y, pw, ph);
      g.restore();

      // Magnifier — source region is exactly LENS_R*pw/ZOOM half-extent around pos
      const R   = r * s;
      const src = R / ZOOM;
      g.save();
      g.beginPath();
      g.arc(pos.x, pos.y, R, 0, Math.PI * 2);
      g.clip();
      // Draw the board section magnified
      g.drawImage(
        board,
        pos.x - src, pos.y - src, src * 2, src * 2,
        pos.x - R,   pos.y - R,   R   * 2, R   * 2
      );
      // Glass shine overlay
      const shine = g.createRadialGradient(
        pos.x - R * 0.4, pos.y - R * 0.45, 0,
        pos.x,           pos.y,             R
      );
      shine.addColorStop(0,   "rgba(255,255,255,.28)");
      shine.addColorStop(0.3, "rgba(255,255,255,0)");
      shine.addColorStop(1,   "rgba(0,0,0,.45)");
      g.fillStyle = shine;
      g.fillRect(pos.x - R, pos.y - R, R * 2, R * 2);
      g.restore();

      // Gold rim
      g.strokeStyle = "#c9a24a";
      g.lineWidth   = W * 0.003;
      g.beginPath();
      g.arc(pos.x, pos.y, R, 0, Math.PI * 2);
      g.stroke();

      // Name banner — rendered below the numbers band so it never overlaps letters
      g.save();
      g.font      = `${W * 0.038}px Cinzel, serif`;
      g.textAlign = "center";
      g.fillStyle = "#ffd77a";
      g.shadowColor = "#000";
      g.shadowBlur  = 18;
      g.fillText(shown.split("").join(" "), W / 2, H * 0.58);
      g.restore();
    }

    // ── rAF helper ─────────────────────────────────────────────────────────
    const animate = (ms, step) => new Promise(done => {
      const t0 = performance.now();
      (function frame(now) {
        const t = skipped
          ? 1
          : Math.max(0, Math.min(1, (now - t0) / ms));
        step(t);
        if (t < 1) requestAnimationFrame(frame); else done();
      })(t0);
    });

    // ── Travel to a letter position ────────────────────────────────────────
    async function travel(to, ms) {
      const from = { ...pos };
      const same = Math.hypot(to.x - from.x, to.y - from.y) < 5;
      // Mid-point arcs slightly downward for a curved path
      const mid  = {
        x: (from.x + to.x) / 2,
        y: (from.y + to.y) / 2 + H * 0.06,
      };
      await animate(ms, t => {
        // Cubic ease-in-out
        const e = t < 0.5
          ? 4 * t * t * t
          : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const u = 1 - e;
        pos = {
          x: u * u * from.x + 2 * u * e * mid.x + e * e * to.x,
          y: u * u * from.y + 2 * u * e * mid.y + e * e * to.y,
        };
        const lean = Math.max(-1, Math.min(1, (to.x - from.x) / (W * 0.4)));
        draw(
          lean * 0.14 * Math.sin(Math.PI * t),
          same ? Math.sin(Math.PI * t) : 0
        );
      });
    }

    // ── Wait for font so the banner doesn't swap mid-animation ────────────
    await document.fonts.load("40px Cinzel").catch(() => {});

    // ── Per-letter loop ────────────────────────────────────────────────────
    const chars = name.toUpperCase().split("");
    // Scale timing so the full name finishes within ~9 s
    const k = Math.min(1, 9000 / (chars.length * 1100));

    for (const ch of chars) {
      if (skipped) break;
      if (map[ch]) {
        await travel(at(ch), 600 * k);
        // Hold with idle wobble
        await animate(500 * k, t => draw(Math.sin(t * Math.PI * 2) * 0.015));
      } else {
        // Space, hyphen, or unmapped character: pause without moving
        await animate(300 * k, () => draw());
      }
      shown += ch;
      draw();
    }

    // Show the full name and travel to GOODBYE
    shown = chars.join("");
    if (!skipped) await travel(at("GOODBYE"), 700);
    draw();
    // Hold on GOODBYE so the user can read the full name
    await animate(1500, () => {});

    cv.remove();
  }

  // ── Expose public API ──────────────────────────────────────────────────────

  window.GhostFX = { spell, skip, cutGhost };
})();
