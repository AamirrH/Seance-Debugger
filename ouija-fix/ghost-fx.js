/* Ouija spelling + ghost cutout. Everything is drawn on one canvas so the magnifier cannot drift. */
(() => {
  // Planchette tuning, as fractions of planchette.png (SIZE is a fraction of board width)
  const SIZE = 0.24, LENS_X = 0.493, LENS_Y = 0.47, LENS_R = 0.165, ZOOM = 1.35;
  let skipped = false;

  const load = src => new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error('Cannot load ' + src));
    i.src = src;
  });

  function pixels(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return { c, g, d: g.getImageData(0, 0, c.width, c.height) };
  }

  // Remove only the dark area connected to the image edge, so dark wood inside survives
  function cutPlanchette(img, limit = 34) {
    const { c, g, d } = pixels(img), w = c.width, h = c.height, p = d.data;
    const seen = new Uint8Array(w * h), stack = [];
    const push = i => {
      if (seen[i]) return;
      seen[i] = 1;
      const k = i * 4;
      if (p[k + 3] < 10 || Math.max(p[k], p[k + 1], p[k + 2]) < limit) { p[k + 3] = 0; stack.push(i); }
    };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < w * (h - 1)) push(i + w);
    }
    g.putImageData(d, 0, 0);
    return c;
  }

  // Ghost: brightness becomes transparency, with a soft edge so no rectangle remains
  async function cutGhost(src = 'assets/ghost.png', floor = 28) {
    const { c, g, d } = pixels(await load(src)), w = c.width, h = c.height, p = d.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const max = Math.max(p[k], p[k + 1], p[k + 2]);
      const edge = Math.min(1, Math.min(x, w - 1 - x) / (w * 0.08), Math.min(y, h - 1 - y) / (h * 0.08));
      const a = Math.max(0, Math.min(1, (max - floor) / 110));
      p[k + 3] = Math.min(p[k + 3], 255 * a * edge);
    }
    g.putImageData(d, 0, 0);
    return c.toDataURL('image/png');
  }

  async function spell(container, name) {
    skipped = false;
    const [board, raw, map] = await Promise.all([
      load('assets/board.png'), load('assets/planchette.png'),
      fetch('letterMap.json').then(r => r.json())
    ]);
    const planchette = cutPlanchette(raw);
    const W = board.naturalWidth, H = board.naturalHeight;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    // cover: fills the window with no black bars
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;z-index:50;background:#000';
    container.appendChild(cv);
    const g = cv.getContext('2d');
    const pw = W * SIZE, ph = pw * planchette.height / planchette.width, r = pw * LENS_R;
    const at = ch => ({ x: map[ch].x / 100 * W, y: map[ch].y / 100 * H });
    let pos = { x: W * 0.5, y: H * 0.55 }, shown = '';

    function draw(tilt = 0, lift = 0) {
      g.drawImage(board, 0, 0, W, H);
      const s = 1 + lift * 0.08;
      g.save();
      g.translate(pos.x, pos.y); g.rotate(tilt); g.scale(s, s);
      g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 30; g.shadowOffsetY = 14 + lift * 30;
      g.drawImage(planchette, -pw * LENS_X, -ph * LENS_Y, pw, ph);
      g.restore();
      // magnifier: the source region is centred on exactly the same point as the lens
      const R = r * s, src = R / ZOOM;
      g.save();
      g.beginPath(); g.arc(pos.x, pos.y, R, 0, Math.PI * 2); g.clip();
      g.drawImage(board, pos.x - src, pos.y - src, src * 2, src * 2, pos.x - R, pos.y - R, R * 2, R * 2);
      const shine = g.createRadialGradient(pos.x - R * .4, pos.y - R * .45, 0, pos.x, pos.y, R);
      shine.addColorStop(0, 'rgba(255,255,255,.28)'); shine.addColorStop(.3, 'rgba(255,255,255,0)');
      shine.addColorStop(1, 'rgba(0,0,0,.45)');
      g.fillStyle = shine; g.fillRect(pos.x - R, pos.y - R, R * 2, R * 2);
      g.restore();
      g.strokeStyle = '#c9a24a'; g.lineWidth = W * 0.003;
      g.beginPath(); g.arc(pos.x, pos.y, R, 0, Math.PI * 2); g.stroke();
      // name banner sits in the empty band above the numbers
      g.save();
      g.font = `${W * 0.038}px Cinzel, serif`; g.textAlign = 'center';
      g.fillStyle = '#ffd77a'; g.shadowColor = '#000'; g.shadowBlur = 18;
      g.fillText(shown.split('').join(' '), W / 2, H * 0.58);
      g.restore();
    }

    const animate = (ms, step) => new Promise(done => {
      const t0 = performance.now();
      (function frame(now) {
        const t = skipped ? 1 : Math.max(0, Math.min(1, (now - t0) / ms));
        step(t);
        if (t < 1) requestAnimationFrame(frame); else done();
      })(t0);
    });

    async function travel(to, ms) {
      const from = { ...pos }, same = Math.hypot(to.x - from.x, to.y - from.y) < 5;
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + H * 0.06 };
      await animate(ms, t => {
        const e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, u = 1 - e;
        pos = { x: u * u * from.x + 2 * u * e * mid.x + e * e * to.x,
                y: u * u * from.y + 2 * u * e * mid.y + e * e * to.y };
        const lean = Math.max(-1, Math.min(1, (to.x - from.x) / (W * 0.4)));
        draw(lean * 0.14 * Math.sin(Math.PI * t), same ? Math.sin(Math.PI * t) : 0);
      });
    }

    await document.fonts.load('40px Cinzel').catch(() => {});
    const chars = name.toUpperCase().split('');
    const k = Math.min(1, 9000 / (chars.length * 1100));
    for (const ch of chars) {
      if (skipped) break;
      if (map[ch]) {
        await travel(at(ch), 600 * k);
        await animate(500 * k, t => draw(Math.sin(t * Math.PI * 2) * 0.015));
      } else await animate(300 * k, () => draw());
      shown += ch;
      draw();
    }
    shown = chars.join('');
    if (!skipped) await travel(at('GOODBYE'), 700);
    draw();
    await animate(1500, () => {});
    cv.remove();
  }

  window.GhostFX = { spell, cutGhost, skip: () => { skipped = true; } };
})();
