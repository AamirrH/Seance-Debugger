"use strict";

const PORTRAIT_MOUTHS = new Set(["speakA", "speakB"]);
const PORTRAIT_MOODS = new Set(["wail", "sad", "confused"]);
const PORTRAIT_POSES = ["idle", "blink", "listening", "thinking", "speakA", "speakB", "wail", "sad", "confused"];
const PORTRAIT_SHEETS = new Map([
  ["banshee", {
    columns: [0, 680, 1359, 2048],
    rows: [[0, 652], [707, 1310], [1370, 1970]],
    eyes: [
      [373, 276], [1038, 268], [1699, 268],
      [374, 928], [1033, 921], [1699, 920],
      [374, 1578], [1032, 1568], [1688, 1567],
    ],
    eyeHeight: 282,
  }],
  ["wendigo", {
    columns: [0, 699, 1366, 2048],
    rows: [[0, 632], [686, 1305], [1358, 1975]],
    eyes: [
      [376, 291], [1029, 295], [1695, 292],
      [375, 958], [1032, 959], [1697, 960],
      [374, 1623], [1034, 1623], [1693, 1623],
    ],
    eyeHeight: 302,
    featherEdges: true,
  }],
  ["poltergeist", {
    columns: [0, 689, 1356, 2048],
    rows: [[0, 671], [722, 1335], [1384, 1999]],
    eyes: [
      [377, 337], [1027, 338], [1688, 335],
      [376, 1010], [1031, 1009], [1684, 1008],
      [375, 1620], [1032, 1631], [1682, 1627],
    ],
    eyeHeight: 345,
    featherEdges: true,
  }],
  ["wraith", {
    columns: [0, 682, 1356, 2048],
    rows: [[0, 637], [686, 1314], [1360, 1975]],
    eyes: [
      [354, 181], [1027, 182], [1709, 182],
      [356, 848], [1029, 846], [1706, 844],
      [359, 1503], [1029, 1510], [1708, 1511],
    ],
    eyeHeight: 216,
    featherEdges: true,
  }],
]);

function loadPortraitImage(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image, () => null);
}

async function loadPortraitSheet(folder, { columns, rows, eyes, eyeHeight, featherEdges }) {
  const sheet = await loadPortraitImage(`/assets/${folder}/sprite-sheet.png`);
  if (!sheet) return null;

  // Crop above the captions and register each face to a common eye position.
  const frames = await Promise.all(PORTRAIT_POSES.map(async (name, index) => {
    const [eyeX, eyeY] = eyes[index];
    const column = index % 3;
    const left = columns[column];
    const [top, bottom] = rows[Math.floor(index / 3)];
    const width = columns[column + 1] - left;
    const height = bottom - top;
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 700;
    const ctx = canvas.getContext("2d");
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const x = 400 - eyeX + left;
    const y = eyeHeight - eyeY + top;
    ctx.drawImage(sheet, left, top, width, height, x, y, width, height);
    if (featherEdges) {
      // Dissolve the sheet's straight edges into the CRT mist.
      const sides = ctx.createLinearGradient(x, 0, x + width, 0);
      sides.addColorStop(0, "black");
      sides.addColorStop(48 / width, "transparent");
      sides.addColorStop(1 - 48 / width, "transparent");
      sides.addColorStop(1, "black");
      ctx.fillStyle = sides;
      ctx.fillRect(x, y, width, height);
      const crown = ctx.createLinearGradient(0, y, 0, y + 24);
      crown.addColorStop(0, "black");
      crown.addColorStop(1, "transparent");
      ctx.fillStyle = crown;
      ctx.fillRect(x, y, width, 24);
    }
    const hem = y + height;
    const mist = ctx.createLinearGradient(0, hem - 168, 0, hem);
    mist.addColorStop(0, "transparent");
    mist.addColorStop(0.36, "rgba(0, 0, 0, 0.18)");
    mist.addColorStop(0.73, "rgba(0, 0, 0, 0.78)");
    mist.addColorStop(1, "black");
    ctx.fillStyle = mist;
    ctx.fillRect(0, hem - 168, canvas.width, 168);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    if (!blob) return [name, null];
    const src = URL.createObjectURL(blob);
    return [name, (await loadPortraitImage(src))?.src];
  }));
  return Object.fromEntries(frames);
}

class GhostPortrait {
  constructor(column) {
    this.column = column;
    this.layers = [...column.querySelectorAll(".portrait-frame")];
    this.fallback = column.querySelector(".ghost-img");
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");
    this.generation = 0;
    this.sheetFrames = new Map();
  }

  async prepare(folder = "wraith") {
    this.hide();
    this.frames = {};
    if (!/^[a-z0-9-]+$/.test(folder || "")) return;
    const generation = this.generation;
    const sheet = PORTRAIT_SHEETS.get(folder);
    if (sheet) {
      if (!this.sheetFrames.has(folder)) this.sheetFrames.set(folder, loadPortraitSheet(folder, sheet));
      const poses = await this.sheetFrames.get(folder);
      if (generation !== this.generation) return;
      if (poses?.idle) {
        this.frames = poses;
        this.column.classList.add("portrait-phosphor");
        return;
      }
      this.sheetFrames.delete(folder);
    }
    const load = async name => (await loadPortraitImage(`/assets/${folder}/${name}.png`))?.src;
    const idle = await load("idle");
    if (!idle || generation !== this.generation) return;
    this.frames.idle = idle;
    for (const name of PORTRAIT_POSES.slice(1)) {
      void load(name).then(src => { if (generation === this.generation) this.frames[name] = src; });
    }
  }

  get animated() { return Boolean(this.frames?.idle); }

  show() {
    if (!this.animated) { this.fallback.hidden = false; return; }
    for (const layer of this.layers) { layer.src = this.frames.idle; layer.hidden = false; }
    this.column.classList.add("portrait-live");
    this.layers[0].classList.add("portrait-active");
    this.pose = "idle";
    this.targetSrc = this.frames.idle;
    this.idle();
    if (!this.motion.matches && typeof KeyframeEffect !== "undefined" && "pseudoElement" in KeyframeEffect.prototype) {
      this.column.style.setProperty("--portrait-glitch", `url("${this.frames.idle}")`);
      // A second, clipped exposure jitters without moving the main portrait.
      this.glitch = this.column.animate(Array.from({ length: 7 }, () => {
        const top = 15 + Math.random() * 65;
        return { opacity: 0.45, clipPath: `inset(${top}% 0 ${92 - top}% 0)`, transform: `translateX(${Math.random() * 18 - 9}px)` };
      }), { duration: 300, easing: "steps(1)", pseudoElement: "::after" });
    }
  }

  hide() {
    this.generation++;
    clearTimeout(this.timer);
    cancelAnimationFrame(this.pendingSwap);
    this.glitch?.cancel();
    this.shake?.cancel();
    this.state = "hidden";
    this.column.classList.remove("portrait-live", "portrait-wailing", "portrait-phosphor");
    this.column.style.removeProperty("--fade");
    this.column.style.removeProperty("--fade-ease");
    this.fallback.hidden = true;
    for (const layer of this.layers) { layer.hidden = true; layer.classList.remove("portrait-active"); }
  }

  timing(from, to) {
    if (this.motion.matches) return [80, "linear"];
    if (PORTRAIT_MOODS.has(to)) return [400, "ease-in-out"];
    if (PORTRAIT_MOODS.has(from) && to === "idle") return [700, "ease-out"];
    if (from === "blink" || to === "blink" || (PORTRAIT_MOUTHS.has(from) && PORTRAIT_MOUTHS.has(to))) return [100, "linear"];
    if (PORTRAIT_MOUTHS.has(to) && ["idle", "listening", "thinking"].includes(from)) return [200, "linear"];
    return [120, from === "wail" ? "ease-out" : "linear"];
  }

  mix(layer) { return parseFloat(getComputedStyle(layer).getPropertyValue("--portrait-mix")); }

  blend(active, duration, easing, wailing) {
    // Freeze the interpolated values first so reversals keep the requested timing.
    const snapshot = this.layers.map(layer => [this.mix(layer), getComputedStyle(layer).scale]);
    this.layers.forEach((layer, index) => {
      layer.style.transition = "none";
      layer.style.setProperty("--portrait-mix", snapshot[index][0]);
      layer.style.scale = snapshot[index][1];
    });
    this.layers[0].getBoundingClientRect();
    this.column.style.setProperty("--fade", `${duration}ms`);
    this.column.style.setProperty("--fade-ease", easing);
    this.column.classList.toggle("portrait-wailing", wailing);
    this.layers.forEach((layer, index) => {
      layer.classList.toggle("portrait-active", index === active);
      layer.style.removeProperty("--portrait-mix");
      layer.style.removeProperty("scale");
      layer.style.removeProperty("transition");
    });
  }

  frame(name) {
    const src = this.frames[name] || this.frames.idle;
    if (this.pose === name && this.targetSrc === src) return;
    const [duration, easing] = this.timing(this.pose, name);
    this.pose = name;
    this.targetSrc = src;
    cancelAnimationFrame(this.pendingSwap);
    this.shake?.cancel();

    const reveal = index => {
      const layer = this.layers[index];
      if (layer.src !== src) layer.src = src;
      this.blend(index, duration, easing, name === "wail");
      if (name === "wail" && !this.motion.matches) {
        this.shake = layer.animate({ transform: ["translateX(0)", "translateX(-5px)", "translateX(4px)", "translateX(-2px)", "translateX(0)"] }, duration);
      }
    };
    const cached = this.layers.findIndex(layer => layer.src === src);
    if (cached >= 0) { reveal(cached); return; }

    const rear = this.mix(this.layers[0]) < this.mix(this.layers[1]) ? 0 : 1;
    if (this.mix(this.layers[rear]) === 0) { reveal(rear); return; }

    // With three poses and only two buffers, clear the dimmer layer before replacing it.
    this.blend(1 - rear, 40, "linear", this.column.classList.contains("portrait-wailing"));
    const swap = () => {
      if (this.mix(this.layers[rear]) === 0) reveal(rear);
      else this.pendingSwap = requestAnimationFrame(swap);
    };
    this.pendingSwap = requestAnimationFrame(swap);
  }

  set(state, frame) {
    if (!this.column.classList.contains("portrait-live")) return;
    clearTimeout(this.timer);
    if (state !== "mood") this.shake?.cancel();
    this.state = state;
    if (frame) this.frame(frame);
  }

  idle() {
    this.set("idle", "idle");
    if (this.state !== "idle") return;
    this.timer = setTimeout(() => {
      this.frame("blink");
      this.timer = setTimeout(() => this.idle(), 120);
    }, 3000 + Math.random() * 3000);
  }

  listen() {
    if (["hidden", "thinking", "speaking"].includes(this.state)) return;
    this.set("listening", "listening");
    this.timer = setTimeout(() => this.idle(), 1500);
  }

  think() { this.set("thinking", "thinking"); }

  speak() {
    this.set("speaking");
    this.mouth = "speakB";
    this.lastMouth = -Infinity;
  }

  letter(character) {
    if (this.state !== "speaking" || !/[\p{L}\p{N}]/u.test(character)) return;
    const now = performance.now();
    if (now - this.lastMouth < 120) return;
    this.mouth = this.mouth === "speakA" ? "speakB" : "speakA";
    this.frame(this.mouth);
    this.lastMouth = now;
  }

  react(mood) {
    this.set("mood", mood === "angry" ? "wail" : mood === "sad" || mood === "confused" ? mood : "idle");
  }

  finish(mood) {
    this.react(mood);
    if (this.state === "mood") this.timer = setTimeout(() => this.idle(), 2500);
  }
}
