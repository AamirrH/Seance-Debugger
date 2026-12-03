/**
 * ghost-fx.js
 *
 * Everything is drawn on one <canvas> so the magnifier cannot drift.
 * Now includes live atmosphere: green smoke particles + candle flicker.
 *
 * Public API  (window.GhostFX):
 *   spell(container, ghostName) → Promise<void>
 *   skip()
 *   cutGhost(src?) → Promise<string>
 */
(() => {
  "use strict";

  // ── Planchette tuning ──────────────────────────────────────────────────────
  const SIZE   = 0.24;    // planchette width as fraction of board width
  const LENS_X = 0.493;   // lens-centre x as fraction of planchette width
  const LENS_Y = 0.47;    // lens-centre y as fraction of planchette height
  const LENS_R = 0.165;   // lens radius as fraction of planchette width
  const ZOOM   = 1.2;     // magnifier zoom — lower = wider view, letter fits fully inside lens

  // ── Movement timing ────────────────────────────────────────────────────────
  // Travel and hold times per letter, in ms.
  // These are the BASE values before the per-name scale factor k is applied.
  const TRAVEL_MS = 1100; // slowed from 600 — the magnifier now has time to settle
  const HOLD_MS   = 700;  // slowed from 500 — letter is readable before reveal
  const MAX_NAME_MS = 14000; // whole name ≤ this many ms

  // Asset paths (served from Express static root)
  const BOARD_SRC      = "/assets/Candlelit Antique Ouija Board.png";
  const PLANCHETTE_SRC = "/assets/Ornate Antique Ouija Planchette.png";
  const GHOST_SRC      = "/assets/Lunging Neon Ectoplasm Ghost.png";
  const LETTER_MAP_URL = "/letterMap.json";

  let skipped      = false;
  let ghostDataURL = null;

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS
  // ══════════════════════════════════════════════════════════════════════════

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
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return { c, g: ctx, d: ctx.getImageData(0, 0, c.width, c.height) };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PLANCHETTE CUTOUT — edge flood-fill, preserves dark wood interior
  // ══════════════════════════════════════════════════════════════════════════

  function cutPlanchette(img, limit = 34) {
    const { c, g, d } = pixels(img);
    const w = c.width, h = c.height, p = d.data;
    const seen = new Uint8Array(w * h), stack = [];
    const push = i => {
      if (seen[i]) return;
      seen[i] = 1;
      const k = i * 4;
      if (p[k + 3] < 10 || Math.max(p[k], p[k + 1], p[k + 2]) < limit) {
        p[k + 3] = 0; stack.push(i);
      }
    };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (x > 0)            push(i - 1);
      if (x < w - 1)        push(i + 1);
      if (i >= w)           push(i - w);
      if (i < w * (h - 1)) push(i + w);
    }
    g.putImageData(d, 0, 0);
    return c;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GHOST CUTOUT — brightness → opacity with edge feather
  // ══════════════════════════════════════════════════════════════════════════

  async function cutGhost(src, floor) {
    if (ghostDataURL) return ghostDataURL;
    src   = src   || GHOST_SRC;
    floor = floor !== undefined ? floor : 28;
    const { c, g, d } = pixels(await load(src));
    const w = c.width, h = c.height, p = d.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k   = (y * w + x) * 4;
        const max = Math.max(p[k], p[k + 1], p[k + 2]);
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

  // ══════════════════════════════════════════════════════════════════════════
  // ATMOSPHERE — smoke particles + candle flicker
  // All values are fractions of canvas W / H so they scale with resolution.
  // ══════════════════════════════════════════════════════════════════════════

  // Candle positions on the board image (fraction of W, H)
  // Top-left candle ≈ (0.045, 0.18), top-right ≈ (0.955, 0.18)
  // The flame tip is a little above that
  const CANDLES = [
    { bx: 0.045, by: 0.18 },   // top-left
    { bx: 0.955, by: 0.18 },   // top-right
  ];

  // Smoke emitter positions (bottom-left and bottom-right corner mist)
  const SMOKE_EMITTERS = [
    { bx: 0.04,  by: 0.92 },   // bottom-left corner
    { bx: 0.14,  by: 0.98 },
    { bx: 0.08,  by: 0.86 },
    { bx: 0.96,  by: 0.92 },   // bottom-right corner
    { bx: 0.86,  by: 0.98 },
    { bx: 0.92,  by: 0.86 },
  ];

  // ── Particle pool ─────────────────────────────────────────────────────────
  class Particle {
    constructor(W, H, emitter) {
      this.reset(W, H, emitter);
    }
    reset(W, H, emitter) {
      this.x  = emitter.bx * W + (Math.random() - 0.5) * W * 0.04;
      this.y  = emitter.by * H + (Math.random() - 0.5) * H * 0.02;
      // Drift upward and slightly inward
      const inward = emitter.bx < 0.5 ? 1 : -1;
      this.vx = (inward * Math.random() * 0.3 + (Math.random() - 0.5) * 0.2) * W * 0.0012;
      this.vy = -(0.4 + Math.random() * 0.6) * H * 0.0015;
      this.life   = 0;
      this.maxLife = 180 + Math.random() * 160;  // frames
      // Size grows then shrinks
      this.baseR  = (0.018 + Math.random() * 0.028) * W;
      this.alpha  = 0;
      this.wobble = Math.random() * Math.PI * 2;
      this.wobbleSpeed = 0.015 + Math.random() * 0.02;
      // Green-teal smoke palette
      const hue = 140 + Math.random() * 40;  // 140-180 = green-teal
      const sat = 60  + Math.random() * 30;
      const lit = 20  + Math.random() * 20;
      this.color = `hsl(${hue},${sat}%,${lit}%)`;
    }
    update(W, H, emitter) {
      this.life++;
      this.wobble += this.wobbleSpeed;
      this.vx += Math.sin(this.wobble) * W * 0.00008;
      this.vy -= H * 0.000015; // slight acceleration upward
      this.x  += this.vx;
      this.y  += this.vy;
      const t = this.life / this.maxLife;
      // Alpha: fade in first 15%, hold, fade out last 30%
      if (t < 0.15)      this.alpha = t / 0.15 * 0.55;
      else if (t < 0.70) this.alpha = 0.55;
      else               this.alpha = (1 - t) / 0.30 * 0.55;
      if (this.life >= this.maxLife) this.reset(W, H, emitter);
    }
    draw(ctx) {
      const r = this.baseR * (0.3 + this.life / this.maxLife * 0.7);
      const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, r);
      grad.addColorStop(0,   this.color.replace(")", `, ${this.alpha})`).replace("hsl", "hsla"));
      grad.addColorStop(0.5, this.color.replace(")", `, ${this.alpha * 0.5})`).replace("hsl", "hsla"));
      grad.addColorStop(1,   "hsla(160,70%,15%,0)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
  }

  function createParticles(W, H) {
    const particles = [];
    // 10-14 particles per emitter, staggered so they don't all birth together
    SMOKE_EMITTERS.forEach(em => {
      const count = 10 + Math.floor(Math.random() * 5);
      for (let i = 0; i < count; i++) {
        const p = new Particle(W, H, em);
        p.life = Math.floor(Math.random() * p.maxLife); // stagger birth
        particles.push({ p, em });
      }
    });
    return particles;
  }

  // ── Candle flicker state ───────────────────────────────────────────────────
  function createCandles() {
    return CANDLES.map(c => ({
      ...c,
      phase:  Math.random() * Math.PI * 2,
      phase2: Math.random() * Math.PI * 2,
      speed:  0.04 + Math.random() * 0.03,
      speed2: 0.07 + Math.random() * 0.05,
    }));
  }

  function drawCandles(ctx, W, H, candles, frame) {
    candles.forEach(c => {
      c.phase  += c.speed;
      c.phase2 += c.speed2;
      // Flicker: combine two sine waves for irregular look
      const flicker = 0.75 + 0.15 * Math.sin(c.phase) + 0.10 * Math.sin(c.phase2 * 2.3);
      const cx = c.bx * W;
      const cy = c.by * H;

      // Outer glow (warm amber)
      const outerR = W * 0.045 * flicker;
      const outer = ctx.createRadialGradient(cx, cy, 0, cx, cy, outerR);
      outer.addColorStop(0,   `rgba(255, 180, 60, ${0.18 * flicker})`);
      outer.addColorStop(0.4, `rgba(255, 140, 20, ${0.10 * flicker})`);
      outer.addColorStop(1,   "rgba(255,100,0,0)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fillStyle = outer;
      ctx.fill();
      ctx.restore();

      // Flame core (bright white-yellow)
      const fh = W * 0.016 * flicker;
      const fw = W * 0.006;
      const flameGrad = ctx.createRadialGradient(cx, cy - fh * 0.3, 0, cx, cy, fh);
      flameGrad.addColorStop(0,   `rgba(255, 255, 220, ${0.9  * flicker})`);
      flameGrad.addColorStop(0.3, `rgba(255, 220, 80,  ${0.7  * flicker})`);
      flameGrad.addColorStop(0.7, `rgba(255, 120, 10,  ${0.4  * flicker})`);
      flameGrad.addColorStop(1,   "rgba(200,60,0,0)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.beginPath();
      // Teardrop flame shape
      ctx.ellipse(cx, cy - fh * 0.4, fw * flicker, fh, 0, 0, Math.PI * 2);
      ctx.fillStyle = flameGrad;
      ctx.fill();
      ctx.restore();
    });
  }

  // ── Draw atmosphere over the board ────────────────────────────────────────
  function drawAtmosphere(ctx, W, H, particles, candles, frame) {
    // Candle flicker first (additive blending, so it brightens the board)
    drawCandles(ctx, W, H, candles, frame);

    // Smoke particles
    particles.forEach(({ p, em }) => {
      p.update(W, H, em);
      p.draw(ctx);
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SKIP
  // ══════════════════════════════════════════════════════════════════════════

  function skip() { skipped = true; }

  // ══════════════════════════════════════════════════════════════════════════
  // MAIN SPELL
  // ══════════════════════════════════════════════════════════════════════════

  async function spell(container, name) {
    skipped = false;

    const [board, raw, map] = await Promise.all([
      load(BOARD_SRC),
      load(PLANCHETTE_SRC),
      fetch(LETTER_MAP_URL).then(r => r.json()),
    ]);

    const planchette = cutPlanchette(raw);

    const W = board.naturalWidth, H = board.naturalHeight;
    const cv = document.createElement("canvas");
    cv.width  = W;
    cv.height = H;
    cv.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;z-index:50;background:#000";
    container.appendChild(cv);

    const g  = cv.getContext("2d");
    const pw = W * SIZE;
    const ph = pw * planchette.height / planchette.width;
    const r  = pw * LENS_R;

    const at = ch => ({ x: map[ch].x / 100 * W, y: map[ch].y / 100 * H });

    let pos   = { x: W * 0.5, y: H * 0.55 };
    let shown = "";
    let frame = 0;

    // ── Initialise atmosphere ──────────────────────────────────────────────
    const particles = createParticles(W, H);
    const candles   = createCandles();

    // ── Draw one frame ─────────────────────────────────────────────────────
    function draw(tilt = 0, lift = 0) {
      frame++;

      // 1. Board background
      g.drawImage(board, 0, 0, W, H);

      // 2. Live atmosphere (smoke + candles) — drawn over the board
      drawAtmosphere(g, W, H, particles, candles, frame);

      // 3. Planchette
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

      // 4. Magnifier
      const R   = r * s;
      const src = R / ZOOM;
      g.save();
      g.beginPath();
      g.arc(pos.x, pos.y, R, 0, Math.PI * 2);
      g.clip();
      g.drawImage(
        board,
        pos.x - src, pos.y - src, src * 2, src * 2,
        pos.x - R,   pos.y - R,   R * 2,   R * 2
      );
      // Glass shine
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

      // 5. Name banner
      g.save();
      g.font        = `${W * 0.038}px Cinzel, serif`;
      g.textAlign   = "center";
      g.fillStyle   = "#ffd77a";
      g.shadowColor = "#000";
      g.shadowBlur  = 18;
      g.fillText(shown.split("").join(" "), W / 2, H * 0.58);
      g.restore();
    }

    // ── rAF loop helper ────────────────────────────────────────────────────
    const animate = (ms, step) => new Promise(done => {
      const t0 = performance.now();
      (function tick(now) {
        const t = skipped ? 1 : Math.max(0, Math.min(1, (now - t0) / ms));
        step(t);
        if (t < 1) requestAnimationFrame(tick); else done();
      })(t0);
    });

    // ── Travel ─────────────────────────────────────────────────────────────
    async function travel(to, ms) {
      const from = { ...pos };
      const same = Math.hypot(to.x - from.x, to.y - from.y) < 5;
      const mid  = {
        x: (from.x + to.x) / 2,
        y: (from.y + to.y) / 2 + H * 0.06,
      };
      await animate(ms, t => {
        const e = t < 0.5
          ? 4 * t * t * t
          : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const u = 1 - e;
        pos = {
          x: u * u * from.x + 2 * u * e * mid.x + e * e * to.x,
          y: u * u * from.y + 2 * u * e * mid.y + e * e * to.y,
        };
        const lean = Math.max(-1, Math.min(1, (to.x - from.x) / (W * 0.4)));
        draw(lean * 0.14 * Math.sin(Math.PI * t), same ? Math.sin(Math.PI * t) : 0);
      });
    }

    // ── Font warm-up ───────────────────────────────────────────────────────
    await document.fonts.load("40px Cinzel").catch(() => {});

    // ── Per-letter loop ────────────────────────────────────────────────────
    const chars = name.toUpperCase().split("");
    const perLetterMs = TRAVEL_MS + HOLD_MS;
    const k = Math.min(1, MAX_NAME_MS / (chars.length * perLetterMs));

    for (const ch of chars) {
      if (skipped) break;
      if (map[ch]) {
        await travel(at(ch), TRAVEL_MS * k);
        await animate(HOLD_MS * k, t => draw(Math.sin(t * Math.PI * 2) * 0.015));
      } else {
        await animate(400 * k, () => draw());
      }
      shown += ch;
      draw();
    }

    // Travel to GOODBYE
    shown = chars.join("");
    if (!skipped) await travel(at("GOODBYE"), 900);
    draw();
    await animate(1500, () => {});

    cv.remove();
  }

  // ── Public API ─────────────────────────────────────────────────────────────
  window.GhostFX = { spell, skip, cutGhost };
})();
