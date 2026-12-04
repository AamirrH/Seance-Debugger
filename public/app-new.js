/**
 * Terminal Ghost Debugger — Rebuilt UI
 * Screen-by-screen flow: Upload → Ouija → Terminal
 *
 * Ouija animation is fully delegated to GhostFX.spell().
 * Ghost image background is removed via GhostFX.cutGhost().
 */

"use strict";

// ══════════════════════════════════════════════════════════════════════════════
// STATE
// ══════════════════════════════════════════════════════════════════════════════

let state = {
  sessionId:   null,
  ghostName:   null,
  inputHistory: [],
  historyIdx:  -1,
};

let seancePending = false;
let portraitReady;

// ══════════════════════════════════════════════════════════════════════════════
// DOM REFS
// ══════════════════════════════════════════════════════════════════════════════

const screenUpload   = document.getElementById("screen-upload");
const dropZone       = document.getElementById("drop-zone");
const fileInput      = document.getElementById("file-input");
const pasteText      = document.getElementById("paste-text");
const summonBtn      = document.getElementById("summon-btn");
const sampleLinks    = document.getElementById("sample-links");
const uploadError    = document.getElementById("upload-error");
const uploadLoading  = document.getElementById("upload-loading");
const uploadFilename = document.getElementById("upload-filename");
const uploadBlackout = document.getElementById("upload-blackout");
const uploadMist     = document.getElementById("upload-mist");
const ambienceToggle = document.getElementById("upload-ambience-toggle");
const ambienceStatus = document.getElementById("upload-ambience-status");
const uploadAmbience = GhostFX.createUploadAmbience(document.getElementById("upload-ambience"));
let ambienceEnabled = null;

const screenOuija    = document.getElementById("screen-ouija");
const ouijaStage     = document.getElementById("ouija-stage");

const screenTerminal   = document.getElementById("screen-terminal");
const terminalMist     = document.getElementById("terminal-mist");
const ghostNameDisplay = document.getElementById("ghost-name-display");
const terminalOutput   = document.getElementById("terminal-output");
const terminalInput    = document.getElementById("terminal-input");
const ghostImg         = document.getElementById("ghost-img");
const portrait         = new GhostPortrait(ghostImg.parentElement);

const transitionOverlay = document.getElementById("transition-overlay");
let stopSmoke;

// ══════════════════════════════════════════════════════════════════════════════
// UTILITIES
// ══════════════════════════════════════════════════════════════════════════════

function showScreen(screen) {
  stopSmoke?.();
  [screenUpload, screenOuija, screenTerminal].forEach(s => s.style.display = "none");
  screen.style.display = "flex";
  stopSmoke = undefined;
  if (screen === screenUpload) stopSmoke = GhostFX.playDeskSmoke(uploadMist);
  if (screen === screenTerminal) stopSmoke = GhostFX.playCrtSmoke(terminalMist);
  if (screen === screenUpload && ambienceEnabled) void uploadAmbience.play();
  if (screen !== screenUpload) uploadAmbience.stop();
  if (screen !== screenTerminal) {
    GhostFX.stopTalkSound();
    GhostFX.stopCrtSound();
  }
}

function showUploadError(msg) { uploadError.textContent = msg; uploadError.hidden = false; }
function clearUploadError()   { uploadError.hidden = true; uploadError.textContent = ""; }
function setLoadingText(show, msg = "Summoning the ghost...") {
  uploadLoading.hidden = !show;
  uploadLoading.textContent = msg;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function escapeHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 1: UPLOAD
// ══════════════════════════════════════════════════════════════════════════════

function setAmbienceEnabled(enabled) {
  ambienceEnabled = enabled;
  ambienceToggle.setAttribute("aria-pressed", String(enabled));
  ambienceStatus.textContent = enabled ? "on" : "off";
  if (enabled) void uploadAmbience.play();
  else uploadAmbience.stop();
}

function startAmbienceOnInteraction(event) {
  if (ambienceEnabled !== null || ambienceToggle.contains(event.target)) return;
  if (!event.isTrusted || navigator.userActivation?.isActive === false) return;
  setAmbienceEnabled(true);
}

ambienceToggle.addEventListener("click", () => setAmbienceEnabled(!ambienceEnabled));
screenUpload.addEventListener("click", startAmbienceOnInteraction);
screenUpload.addEventListener("keydown", startAmbienceOnInteraction);

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("dragover", e => {
  if (!e.dataTransfer.types.includes("Files")) return;
  e.preventDefault();
  dropZone.classList.add("drag-over");
});
dropZone.addEventListener("dragleave", e => {
  if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove("drag-over");
});
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) readFileAndSummon(file);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) readFileAndSummon(fileInput.files[0]);
  fileInput.value = "";
});

function readFileAndSummon(file) {
  if (seancePending) return;
  clearUploadError();
  setUploadFilename(file.name);
  if (file.size > 2 * 1024 * 1024) { showUploadError("File exceeds 2 MB limit."); return; }
  GhostFX.prepareSlideAudio();
  const reader = new FileReader();
  reader.onload  = e => startSeance(e.target.result);
  reader.onerror = () => showUploadError("Could not read the file.");
  reader.readAsText(file);
}

function setUploadFilename(name) {
  uploadFilename.hidden = !name;
  uploadFilename.textContent = name;
  uploadFilename.title = name;
}

summonBtn.addEventListener("click", () => {
  clearUploadError();
  const text = pasteText.value.trim();
  if (!text) { showUploadError("Paste or upload a crash log first."); return; }
  setUploadFilename("");
  GhostFX.prepareSlideAudio();
  startSeance(text);
});

async function startSeance(text) {
  if (seancePending) return;
  GhostFX.prepareTalkAudio();
  GhostFX.prepareCrtStartAudio();
  seancePending = true;
  dropZone.disabled = true;
  summonBtn.disabled = true;
  clearUploadError();
  setLoadingText(true, "Identifying the crash...");
  try {
    const res  = await fetch("/api/seance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = await res.json();
    if (!res.ok) { setLoadingText(false); showUploadError(data.error || "Server error"); return; }

    setLoadingText(false);
    state.sessionId   = data.sessionId;
    state.ghostName   = data.ghostName;
    portraitReady = portrait.prepare(data.classification?.errors[0]?.portrait);

    await transitionToOuija(data.classification);
  } catch (err) {
    setLoadingText(false);
    showUploadError("Connection failed: " + err.message);
  } finally {
    seancePending = false;
    dropZone.disabled = false;
    summonBtn.disabled = false;
  }
}

async function loadSamples() {
  try {
    const res     = await fetch("/api/seance/samples");
    if (!res.ok) return;
    const samples = await res.json();
    sampleLinks.innerHTML = "";
    for (const s of samples) {
      const a = document.createElement("a");
      a.className   = "sample-link";
      a.href        = `/api/seance/samples/${s.id}`;
      a.textContent = s.title;
      a.title       = s.description;
      a.addEventListener("click", e => {
        e.preventDefault();
        loadSample(s.id);
      });
      sampleLinks.appendChild(a);
    }
  } catch {}
}

async function loadSample(id) {
  if (seancePending) return;
  GhostFX.prepareSlideAudio();
  clearUploadError();
  setUploadFilename("");
  setLoadingText(true, "Loading sample...");
  try {
    const res    = await fetch(`/api/seance/samples/${id}`);
    const sample = await res.json();
    if (!res.ok) throw new Error(sample.error || "Sample unavailable");
    await startSeance(sample.text);
  } catch (err) {
    if (seancePending) return;
    setLoadingText(false);
    showUploadError("Failed to load sample: " + err.message);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 2: OUIJA — delegated to GhostFX.spell()
// ══════════════════════════════════════════════════════════════════════════════

async function transitionToOuija(classification) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  uploadAmbience.stop(reducedMotion ? 0 : 400);
  if (!reducedMotion) {
    screenUpload.classList.add("upload-departing");
    await uploadBlackout.getAnimations()[0]?.finished.catch(() => {});
    transitionOverlay.style.opacity = "1";
    transitionOverlay.style.transition = "";
    transitionOverlay.hidden = false;
  }

  showScreen(screenOuija);

  if (!reducedMotion) {
    screenUpload.classList.remove("upload-departing");
    // Fade board in
    transitionOverlay.getBoundingClientRect();
    transitionOverlay.style.transition = "opacity 0.6s ease";
    transitionOverlay.style.opacity    = "0";
    await sleep(650);
    transitionOverlay.hidden           = true;
    transitionOverlay.style.transition = "";
    transitionOverlay.style.opacity    = "1";
  }

  // Run the full Ouija animation; GhostFX mounts/unmounts its own DOM
  await GhostFX.spell(ouijaStage, state.ghostName || "GHOST");

  await transitionToTerminal(classification);
}

// ══════════════════════════════════════════════════════════════════════════════
// TRANSITION: OUIJA → TERMINAL  (candle flicker + CRT power-on)
// ══════════════════════════════════════════════════════════════════════════════

async function transitionToTerminal(classification) {
  // Fade to black
  transitionOverlay.hidden           = false;
  transitionOverlay.style.transition = "opacity 0.5s ease";
  transitionOverlay.style.opacity    = "1";
  await sleep(600);

  // Set up terminal screen while hidden
  ghostNameDisplay.textContent = state.ghostName   || "";

  await portraitReady;
  if (!portrait.animated) {
    try { ghostImg.src = await GhostFX.cutGhost(); } catch { /* Keep the original fallback. */ }
  }

  terminalInput.disabled = true;
  showScreen(screenTerminal);

  // CRT power-on: start as a horizontal line, then expand
  transitionOverlay.style.transition = "";
  transitionOverlay.style.clipPath   = "inset(49.5% 0 49.5% 0)";
  transitionOverlay.style.opacity    = "1";

  GhostFX.startCrtSound();
  try {
    await sleep(300); // static

    transitionOverlay.style.transition = "clip-path 0.8s ease-out, opacity 0.5s ease-out 0.5s";
    transitionOverlay.style.clipPath   = "inset(0% 0 0% 0)";
    transitionOverlay.style.opacity    = "0";
    await sleep(1100);
  } finally {
    GhostFX.stopCrtSound();
  }

  transitionOverlay.hidden           = true;
  transitionOverlay.style.transition = "";
  transitionOverlay.style.clipPath   = "";
  transitionOverlay.style.opacity    = "1";

  printContactStatus(classification);
  portrait.show();
  terminalInput.disabled = false;
  terminalInput.focus();
}

function printContactStatus(classification) {
  printSystem("Contact established.");
  const errors = classification?.errors ?? [];
  if (errors.length === 0) {
    printSystem("The logs had no supported Codex match.");
  }
  const primaryLabel = classification?.source === "deterministic" ? "Log pattern match" : "Codex match";
  errors.forEach(({ category, error, lines }, index) => {
    const label = index === 0 ? primaryLabel : "Also detected";
    const citations = lines.map(line => `[L${line}]`).join(" ");
    printSystem(`${label} - ${category} / ${error} ${citations}`.trimEnd());
  });
  printSystem("Retrieving memories... ready.");
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 3: TERMINAL
// ══════════════════════════════════════════════════════════════════════════════

async function typewriterPrint(text, invalidCitations, mood) {
  if (screenTerminal.style.display !== "flex") return;
  if (portrait.animated) portrait.speak();
  else ghostImg.classList.add("speaking");
  let soundStarted = false;
  try {
    const step = Math.max(1, Math.ceil(text.length / 550));
    for (const line of text.split("\n")) {
      const body = printGhost("");
      const characters = Array.from(line);
      for (let i = step; i < characters.length + step; i += step) {
        if (screenTerminal.style.display !== "flex") return;
        const visible = characters.slice(0, i);
        const rendered = visible.join("");
        body.innerHTML = formatText(escapeHtml(rendered), invalidCitations);
        terminalOutput.scrollTop = terminalOutput.scrollHeight;
        portrait.letter(visible[visible.length - 1] || "");
        if (!soundStarted && rendered.trim()) {
          soundStarted = GhostFX.startTalkSound();
        }
        await sleep(16);
      }
    }
  } finally {
    GhostFX.stopTalkSound();
    if (portrait.animated) portrait.finish(mood);
    else ghostImg.classList.remove("speaking");
  }
}

// ── Output helpers ─────────────────────────────────────────────────────────────

function appendLine(prefixChar, prefixCls, text, bodyCls, inv = []) {
  const row  = document.createElement("div");
  row.className = "terminal-line";

  const pre  = document.createElement("span");
  pre.className = "line-prefix " + prefixCls;
  pre.textContent = prefixChar;

  const body = document.createElement("span");
  body.className = "line-content " + bodyCls;
  body.innerHTML = formatText(escapeHtml(text), inv);

  row.appendChild(pre);
  row.appendChild(body);
  terminalOutput.appendChild(row);
  terminalOutput.scrollTop = terminalOutput.scrollHeight;
  return body;
}

function printGhost(text, inv = []) { return appendLine("",  "line-prefix-ghost",  text, "line-ghost",  inv); }
function printUser(text)            { appendLine(">", "line-prefix-user",   text, "line-user");        }
function printSystem(text)          { appendLine("*", "line-prefix-system", text, "line-system");      }
function printError(text)           { appendLine("!", "line-prefix-system", text, "line-error");       }

function formatText(html, inv = []) {
  return html.replace(/\[L(\d+)(?:-(\d+))?\]/g, (match, start, end) => {
    const from = Number(start);
    const to = end ? Number(end) : from;
    const invalid = !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || to < from
      || inv.some(line => line >= from && line <= to);
    const cls = invalid ? "citation-invalid" : "citation";
    return `<span class="${cls}">${match}</span>`;
  });
}

// ── Terminal input ─────────────────────────────────────────────────────────────

terminalInput.addEventListener("input", () => portrait.listen());
terminalInput.addEventListener("keydown", async e => {
  if (e.key === "Enter") {
    const val = terminalInput.value.trim();
    if (!val) return;
    terminalInput.value = "";
    state.inputHistory.unshift(val);
    state.historyIdx = -1;
    printUser(val);
    await handleInput(val);
  } else if (e.key === "ArrowUp") {
    state.historyIdx = Math.min(state.historyIdx + 1, state.inputHistory.length - 1);
    terminalInput.value = state.inputHistory[state.historyIdx] ?? "";
    e.preventDefault();
  } else if (e.key === "ArrowDown") {
    state.historyIdx = Math.max(state.historyIdx - 1, -1);
    terminalInput.value = state.historyIdx >= 0 ? state.inputHistory[state.historyIdx] : "";
    e.preventDefault();
  }
});

async function handleInput(question) {
  GhostFX.prepareTalkAudio();
  terminalInput.disabled = true;
  portrait.think();
  try {
    const res  = await fetch(`/api/seance/${state.sessionId}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const data = await res.json();
    if (!res.ok) { printError(data.error || "Error"); return; }
    if (data.banished) { printSystem(data.answer); setTimeout(resetToUpload, 1800); return; }
    if (data.exportMd) { printGhost(data.answer); downloadMd(data.exportMd); return; }
    await typewriterPrint(data.answer, data.invalidCitations || [], data.mood);
    if (data.invalidCitations?.length)
      printSystem(`Warning: ghost cited invalid lines ${data.invalidCitations.join(", ")}`);
  } catch (err) {
    printError("Connection failed: " + err.message);
  } finally {
    if (portrait.state === "thinking") portrait.idle();
    terminalInput.disabled = false;
    terminalInput.focus();
  }
}

function downloadMd(md) {
  const blob = new Blob([md], { type: "text/markdown" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href = url; a.download = `death-certificate-${state.ghostName || "ghost"}.md`;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
  printSystem("Death certificate downloaded.");
}

function resetToUpload() {
  portrait.hide();
  state = { sessionId: null, ghostName: null,
            inputHistory: [], historyIdx: -1 };
  terminalOutput.innerHTML = "";
  pasteText.value = "";
  setUploadFilename("");
  clearUploadError();
  showScreen(screenUpload);
}

// ══════════════════════════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════════════════════════

showScreen(screenUpload);
loadSamples();
