/**
 * ghost-fx.js
 *
 * Everything is drawn on one <canvas> so the magnifier cannot drift.
 * Includes drifting green smoke and candlelight around the board.
 *
 * Public API  (window.GhostFX):
 *   spell(container, ghostName) → Promise<void>
 *   prepareSlideAudio()
 *   createUploadAmbience(audio) → { play, stop }
 *   playDeskSmoke(canvas) → () => void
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
  // Edited from "Glass sliding.m4a" by amyvmallett (CC0): https://freesound.org/people/amyvmallett/sounds/677243/
  const SLIDE_SRC      = "/assets/planchette-slide.wav";
  // Edited from "Videogame Talk Beep" by nugsano (CC0): https://freesound.org/people/nugsano/sounds/842201/
  const TALK_SRC       = "/assets/ghost-talk-beep.wav";
  const CRT_START_SRC  = "/assets/crt-power-on.wav";

  let skipped      = false;
  let ghostDataURL = null;
  let smokeTexture;
  let audioContext, slideBuffer, slideLoading, slideSource;
  let talkBuffer, talkLoading, talkSound;
  let crtStartBuffer, crtStartLoading, crtStartSource;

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

  function resumeAudioContext() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      audioContext ??= new Context();
      if (audioContext.state !== "running") void audioContext.resume().catch(() => {});
      return audioContext;
    } catch { return; }
  }

  function createUploadAmbience(audio) {
    let gain, pauseTimer;
    let playingRequested = false;

    function fadeTo(volume, seconds) {
      const now = audioContext.currentTime;
      const level = gain.gain.value;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(seconds ? level : volume, now);
      if (seconds) gain.gain.linearRampToValueAtTime(volume, now + seconds);
    }

    async function play() {
      clearTimeout(pauseTimer);
      const alreadyPlaying = playingRequested && !audio.paused;
      playingRequested = true;
      const context = resumeAudioContext();
      if (!context || alreadyPlaying) return;
      try {
        if (!gain) {
          gain = context.createGain();
          gain.gain.value = 0;
          context.createMediaElementSource(audio).connect(gain).connect(context.destination);
        }
        await audio.play();
        if (playingRequested) fadeTo(0.32, 0.45);
      } catch { /* Audio is optional. */ }
    }

    function stop(fadeMs = 0) {
      clearTimeout(pauseTimer);
      playingRequested = false;
      if (gain) fadeTo(0, fadeMs / 1000);
      if (fadeMs && !audio.paused) pauseTimer = setTimeout(() => audio.pause(), fadeMs);
      else audio.pause();
    }

    return { play, stop };
  }

  async function loadAudioBuffer(context, url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Could not load audio: " + url);
    return context.decodeAudioData(await response.arrayBuffer());
  }

  function prepareSlideAudio() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = resumeAudioContext();
    if (!context || slideBuffer || slideLoading) return;
    slideLoading = loadAudioBuffer(context, SLIDE_SRC)
      .then(buffer => { slideBuffer = buffer; })
      .catch(() => {})
      .finally(() => { slideLoading = undefined; });
  }

  function prepareTalkAudio() {
    const context = resumeAudioContext();
    if (!context || talkBuffer || talkLoading) return;
    talkLoading = loadAudioBuffer(context, TALK_SRC)
      .then(buffer => { talkBuffer = buffer; })
      .catch(() => {})
      .finally(() => { talkLoading = undefined; });
  }

  function prepareCrtStartAudio() {
    const context = resumeAudioContext();
    if (!context || crtStartBuffer || crtStartLoading) return;
    crtStartLoading = loadAudioBuffer(context, CRT_START_SRC)
      .then(buffer => { crtStartBuffer = buffer; })
      .catch(() => {})
      .finally(() => { crtStartLoading = undefined; });
  }

  function startCrtSound() {
    if (!crtStartBuffer || audioContext?.state !== "running") return;
    stopCrtSound();
    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    source.buffer = crtStartBuffer;
    gain.gain.value = 0.55;
    source.connect(gain).connect(audioContext.destination);
    source.onended = () => {
      if (crtStartSource === source) crtStartSource = undefined;
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    crtStartSource = source;
  }

  function stopCrtSound() {
    const source = crtStartSource;
    crtStartSource = undefined;
    source?.stop();
  }

  function startTalkSound() {
    if (talkSound) return true;
    if (!talkBuffer || audioContext?.state !== "running") return false;
    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    source.buffer = talkBuffer;
    source.loop = true;
    gain.gain.value = 0.22;
    source.connect(gain).connect(audioContext.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
    talkSound = { source, gain };
    return true;
  }

  function stopTalkSound() {
    if (!talkSound) return;
    const { source, gain } = talkSound;
    talkSound = undefined;
    const now = audioContext.currentTime;
    const end = now + 0.008;
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, end);
    source.stop(end);
  }

  function startSlideSound(remainingMs) {
    if (!slideBuffer || audioContext?.state !== "running") return;
    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    const start = audioContext.currentTime;
    const duration = remainingMs / 1000;
    const end = start + duration;
    const fade = Math.min(0.025, duration / 3);
    source.buffer = slideBuffer;
    source.playbackRate.value = slideBuffer.duration / duration;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.55, start + fade);
    gain.gain.setValueAtTime(0.55, end - fade);
    gain.gain.linearRampToValueAtTime(0, end);
    source.connect(gain).connect(audioContext.destination);
    source.onended = () => {
      if (slideSource === source) slideSource = undefined;
      source.disconnect();
      gain.disconnect();
    };
    slideSource = source;
    source.start(start);
    source.stop(end);
  }

  function stopSlideSound() {
    const source = slideSource;
    slideSource = undefined;
    source?.stop();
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

  // Atmosphere uses cached soft textures and elapsed time in seconds.
  const CANDLES = [
    { x: 0.012, y: 0.027, phase: 0.4, speed: 3.1 },
    { x: 0.987, y: 0.052, phase: 2.2, speed: 4.3 },
  ];

  const SMOKE_STREAMS = [
    { phase: 0.13, duration: 10.2, y: 0.87, width: 0.31, height: 0.105, alpha: 0.59, direction: 1 },
    { phase: 0.63, duration: 10.2, y: 0.87, width: 0.31, height: 0.105, alpha: 0.59, direction: 1 },
    { phase: 0.25, duration: 8, y: 0.94, width: 0.39, height: 0.15, alpha: 0.88, direction: 1 },
    { phase: 0.7, duration: 8, y: 0.94, width: 0.39, height: 0.15, alpha: 0.88, direction: 1 },
    { phase: 0.48, duration: 11.6, y: 0.99, width: 0.45, height: 0.14, alpha: 0.72, direction: -1 },
    { phase: 0.91, duration: 11.6, y: 0.99, width: 0.45, height: 0.14, alpha: 0.72, direction: -1 },
  ];

  const CRT_SMOKE_STREAMS = [
    { phase: 0.39, duration: 21, y: 0.32, width: 0.61, height: 0.23, alpha: 0.39, direction: 1 },
    { phase: 0.67, duration: 18, y: 0.56, width: 0.74, height: 0.25, alpha: 0.48, direction: -1 },
    { phase: 0.32, duration: 14, y: 0.76, width: 0.79, height: 0.24, alpha: 0.66, direction: 1 },
    { phase: 0.19, duration: 17, y: 0.90, width: 0.88, height: 0.19, alpha: 0.74, direction: -1 },
    { phase: 0.73, duration: 17, y: 0.90, width: 0.88, height: 0.19, alpha: 0.74, direction: -1 },
  ];

  function createSmokeTexture() {
    const texture = document.createElement("canvas");
    texture.width = 384;
    texture.height = 128;
    const ctx = texture.getContext("2d");

    // Overlap soft strokes along a curve so each plume has a recognizable shape.
    for (const [x, y, width, height, angle] of [
      [55, 81, 52, 15, -0.17],
      [110, 77, 74, 20, -0.04],
      [172, 68, 87, 25, -0.1],
      [230, 56, 75, 22, 0.04],
      [278, 59, 64, 25, 0.12],
      [331, 46, 48, 16, -0.24],
    ]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(width, height);
      const edge = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      edge.addColorStop(0, "rgba(139, 211, 174, 0.61)");
      edge.addColorStop(0.38, "rgba(98, 174, 141, 0.30)");
      edge.addColorStop(1, "rgba(76, 132, 110, 0)");
      ctx.fillStyle = edge;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    return texture;
  }

  function createGlowTexture() {
    const texture = document.createElement("canvas");
    texture.width = texture.height = 128;
    const ctx = texture.getContext("2d");
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, "rgba(255, 220, 157, 0.76)");
    glow.addColorStop(0.32, "rgba(250, 165, 67, 0.44)");
    glow.addColorStop(0.66, "rgba(238, 135, 42, 0.14)");
    glow.addColorStop(1, "rgba(236, 128, 28, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    return texture;
  }

  function createLensTexture() {
    const texture = document.createElement("canvas");
    texture.width = texture.height = 128;
    const ctx = texture.getContext("2d");
    const edge = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    edge.addColorStop(0.64, "rgba(0, 0, 0, 0)");
    edge.addColorStop(1, "rgba(0, 0, 0, 0.28)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 128, 128);
    const glint = ctx.createRadialGradient(38, 27, 0, 38, 27, 26);
    glint.addColorStop(0, "rgba(255, 244, 218, 0.16)");
    glint.addColorStop(1, "rgba(255, 244, 218, 0)");
    ctx.fillStyle = glint;
    ctx.fillRect(0, 0, 128, 128);
    return texture;
  }

  function drawSmoke(ctx, W, H, texture, time, streams = SMOKE_STREAMS) {
    ctx.save();
    for (const stream of streams) {
      const progress = (time / stream.duration + stream.phase) % 1;
      const x = 0.5 + (progress - 0.5) * 1.58 * stream.direction;
      const y = stream.y - Math.sin(Math.PI * progress) * 0.021;
      const width = W * stream.width * (0.94 + progress * 0.12);
      const height = H * stream.height;
      // Fade out beyond the viewport before the plume wraps to the other side.
      ctx.globalAlpha = stream.alpha * Math.min(1, progress * 7, (1 - progress) * 7);
      ctx.save();
      ctx.translate(x * W, y * H);
      ctx.scale(stream.direction, 1);
      ctx.drawImage(texture, -width / 2, -height / 2, width, height);
      ctx.restore();
    }
    ctx.restore();
  }

  function playSmoke(canvas, streams, heightScale = 1) {
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    const fullHeight = height * heightScale;
    const smoke = (smokeTexture ??= createSmokeTexture());
    const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
    let frame;

    function draw(time) {
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate(0, height - fullHeight);
      drawSmoke(ctx, width, fullHeight, smoke, time, streams);
      ctx.restore();
    }

    function updateMotion() {
      cancelAnimationFrame(frame);
      draw(0);
      if (motionPreference.matches) return;
      const start = performance.now();
      function animate(now) {
        draw((now - start) / 1000);
        frame = requestAnimationFrame(animate);
      }
      frame = requestAnimationFrame(animate);
    }

    updateMotion();
    motionPreference.addEventListener("change", updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      motionPreference.removeEventListener("change", updateMotion);
    };
  }

  function playDeskSmoke(canvas) { return playSmoke(canvas, SMOKE_STREAMS, 4); }
  function playCrtSmoke(canvas) { return playSmoke(canvas, CRT_SMOKE_STREAMS); }

  function drawCandles(ctx, W, H, texture, time) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const candle of CANDLES) {
      const flicker = 0.63 + 0.24 * Math.sin(candle.phase + time * candle.speed)
        + 0.12 * Math.sin(candle.phase * 2 + time * candle.speed * 2.7);
      const radius = W * (0.024 + flicker * 0.031);
      ctx.globalAlpha = flicker;
      ctx.drawImage(texture, candle.x * W - radius, candle.y * H - radius, radius * 2, radius * 2);
    }
    ctx.restore();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SKIP
  // ══════════════════════════════════════════════════════════════════════════

  function skip() {
    skipped = true;
    stopSlideSound();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MAIN SPELL
  // ══════════════════════════════════════════════════════════════════════════

  async function spell(container, name) {
    skipped = false;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const type = getComputedStyle(container);
    const fontFamily = type.getPropertyValue("--font-mono").trim() || "monospace";
    const fontWeight = type.getPropertyValue("--ouija-font-weight").trim() || "700";
    const tracking = parseFloat(type.getPropertyValue("--ouija-tracking")) || 0;
    const ink = type.getPropertyValue("--ouija-ink").trim() || "#ffe2a0";

    const [board, raw, map] = await Promise.all([
      load(BOARD_SRC),
      load(PLANCHETTE_SRC),
      fetch(LETTER_MAP_URL).then(r => r.json()),
      document.fonts.load(`${fontWeight} 40px ${fontFamily}`).catch(() => {}),
    ]);

    if (skipped) return;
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

    let visibleLeft = 0;
    let visibleBottom = H;
    const updateCrop = (width, height) => {
      if (!width || !height) return;
      // Cover crops symmetrically in board coordinates.
      visibleLeft = (W - Math.min(W, H * width / height)) / 2;
      visibleBottom = (H + Math.min(H, W * height / width)) / 2;
    };
    updateCrop(cv.clientWidth, cv.clientHeight);
    const viewportObserver = new ResizeObserver(([{ contentRect }]) => {
      updateCrop(contentRect.width, contentRect.height);
    });
    viewportObserver.observe(cv);

    const at = ch => ({ x: map[ch].x / 100 * W, y: map[ch].y / 100 * H });
    const fullName = name.toUpperCase();
    const chars = fullName.split("");
    const nameSize = W * 0.034;
    g.font = `${fontWeight} ${nameSize}px ${fontFamily}`;
    g.letterSpacing = `${nameSize * tracking}px`;
    const nameMetrics = g.measureText(fullName);
    const nameBaseline = (H + nameMetrics.actualBoundingBoxAscent - nameMetrics.actualBoundingBoxDescent) / 2;
    const maxNameWidth = W * 0.49;
    const bannerWidth = Math.min(nameMetrics.width, maxNameWidth) + W * 0.095;
    const bannerHeight = H * 0.075;
    const bannerLeft = (W - bannerWidth) / 2;
    const banner = g.createLinearGradient(bannerLeft, 0, bannerLeft + bannerWidth, 0);
    banner.addColorStop(0, "rgba(23, 13, 8, 0)");
    banner.addColorStop(0.065, "rgba(23, 13, 8, 0.92)");
    banner.addColorStop(0.935, "rgba(23, 13, 8, 0.92)");
    banner.addColorStop(1, "rgba(23, 13, 8, 0)");

    let pos = { x: W * 0.5, y: H * 0.55 };
    let shown = "";

    // ── Initialise atmosphere ──────────────────────────────────────────────
    const smoke = (smokeTexture ??= createSmokeTexture());
    const glow = createGlowTexture();
    const lens = createLensTexture();
    const startedAt = performance.now();

    // ── Draw one frame ─────────────────────────────────────────────────────
    function draw(tilt = 0, lift = 0) {
      const time = reducedMotion ? 0 : (performance.now() - startedAt) / 1000;

      // 1. Board background
      g.drawImage(board, 0, 0, W, H);

      // 2. Live atmosphere (smoke + candles) — drawn over the board
      drawSmoke(g, W, H, smoke, time);
      drawCandles(g, W, H, glow, time);

      // Center the reveal on the viewport while the moving lens stays in front.
      if (shown.length) {
        g.fillStyle = banner;
        g.fillRect(bannerLeft, (H - bannerHeight) / 2, bannerWidth, bannerHeight);
        g.textAlign = "center";
        g.fillStyle = ink;
        g.fillText(shown, W / 2, nameBaseline, maxNameWidth);
      }

      // 3. Planchette
      const bottomScale = (visibleBottom - H * 0.01 - pos.y) / (ph * (1 - LENS_Y));
      const sideClearance = Math.min(pos.x - visibleLeft, W - visibleLeft - pos.x);
      const sideScale = (sideClearance - W * 0.004) / r;
      const fitScale = Math.max(0.35, Math.min(bottomScale, sideScale));
      const s = Math.min(1 + lift * 0.08, fitScale);
      g.save();
      g.translate(pos.x, pos.y);
      g.rotate(tilt);
      g.scale(s, s);
      g.shadowColor   = "rgba(0,0,0,.75)";
      g.shadowBlur    = 19;
      g.shadowOffsetY = 9 + lift * 22;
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
      g.drawImage(lens, pos.x - R, pos.y - R, R * 2, R * 2);
      g.restore();

      // Outline the gold rim against both the planchette and the board.
      g.beginPath();
      g.arc(pos.x, pos.y, R, 0, Math.PI * 2);
      g.strokeStyle = "#31200f";
      g.lineWidth = W * 0.005;
      g.stroke();
      g.strokeStyle = "#e9c77b";
      g.lineWidth = W * 0.0026;
      g.stroke();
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
      if (reducedMotion) {
        pos = to;
        draw();
        return;
      }
      const from = { ...pos };
      const same = Math.hypot(to.x - from.x, to.y - from.y) < 5;
      const mid  = {
        x: (from.x + to.x) / 2,
        y: (from.y + to.y) / 2 + H * 0.06,
      };
      let startedMoving = false;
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
        if (!startedMoving && t > 0 && t < 1) {
          startedMoving = true;
          startSlideSound(ms * (1 - t));
        }
      }).finally(stopSlideSound);
    }

    // ── Per-letter loop ────────────────────────────────────────────────────
    const perLetterMs = TRAVEL_MS + HOLD_MS;
    const k = Math.min(1, MAX_NAME_MS / (chars.length * perLetterMs));

    try {
      for (const ch of chars) {
        if (skipped) break;
        if (map[ch]) {
          await travel(at(ch), TRAVEL_MS * k);
          await animate(HOLD_MS * k, t => {
            if (!reducedMotion) draw(Math.sin(t * Math.PI * 2) * 0.015);
          });
        } else {
          await animate(400 * k, () => { if (!reducedMotion) draw(); });
        }
        shown += ch;
        draw();
      }

      // Travel to GOODBYE
      if (!skipped) {
        await travel(at("GOODBYE"), 900);
        await animate(1500, () => { if (!reducedMotion) draw(); });
      }
    } finally {
      stopSlideSound();
      viewportObserver.disconnect();
      cv.remove();
    }
  }

  // ── Public API ─────────────────────────────────────────────────────────────
  window.GhostFX = {
    spell, skip, cutGhost, playDeskSmoke, playCrtSmoke, prepareSlideAudio, createUploadAmbience,
    prepareTalkAudio, startTalkSound, stopTalkSound,
    prepareCrtStartAudio, startCrtSound, stopCrtSound,
  };
})();
