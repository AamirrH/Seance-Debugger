"use strict";

class GhostPortrait {
  constructor(column) {
    this.column = column;
    this.layers = [...column.querySelectorAll(".portrait-frame")];
    this.fallback = column.querySelector(".ghost-img");
    this.motion = matchMedia("(prefers-reduced-motion: reduce)");
    this.generation = 0;
  }

  async prepare(folder) {
    this.hide();
    this.frames = {};
    if (!/^[a-z0-9-]+$/.test(folder || "")) return;
    const generation = this.generation;
    const load = async name => {
      const img = new Image();
      img.src = `/assets/${folder}/${name}.png`;
      return img.decode().then(() => img.src, () => null);
    };
    const idle = await load("idle");
    if (!idle || generation !== this.generation) return;
    this.frames.idle = idle;
    for (const name of ["blink", "listening", "thinking", "speakA", "speakB", "wail", "sad", "confused"]) {
      void load(name).then(src => { if (generation === this.generation) this.frames[name] = src; });
    }
  }

  get animated() { return Boolean(this.frames?.idle); }

  show() {
    if (!this.animated) { this.fallback.hidden = false; return; }
    for (const layer of this.layers) { layer.src = this.frames.idle; layer.hidden = false; }
    this.column.classList.add("portrait-live");
    this.active = 1;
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
    this.glitch?.cancel();
    this.shake?.cancel();
    this.state = "hidden";
    this.column.classList.remove("portrait-live");
    this.fallback.hidden = true;
    for (const layer of this.layers) { layer.hidden = true; layer.classList.remove("portrait-active"); }
  }

  // Change the rear buffer, then crossfade the two layers in place.
  frame(name) {
    const src = this.frames[name] || this.frames.idle;
    const current = this.layers[this.active];
    const next = this.layers[1 - this.active];
    if (current.classList.contains("portrait-active") && current.src === src) return;
    next.src = src;
    current.classList.remove("portrait-active");
    next.classList.add("portrait-active");
    this.active = 1 - this.active;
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
    this.shake?.cancel();
    if (this.state !== "mood" || mood !== "angry" || this.motion.matches) return;
    this.shake = this.layers[this.active].animate({ transform: ["translateX(0)", "translateX(-5px)", "translateX(4px)", "translateX(-2px)", "translateX(0)"] }, 400);
  }

  finish(mood) {
    this.react(mood);
    if (this.state === "mood") this.timer = setTimeout(() => this.idle(), 2500);
  }
}
