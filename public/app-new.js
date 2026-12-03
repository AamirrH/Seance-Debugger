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
  serviceName: null,
  autopsy:     null,
  classification: null,
  inputHistory: [],
  historyIdx:  -1,
};

let analysisFetchPromise = null;
let seancePending = false;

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

const screenOuija    = document.getElementById("screen-ouija");
const ouijaStage     = document.getElementById("ouija-stage");

const screenTerminal   = document.getElementById("screen-terminal");
const ghostNameDisplay = document.getElementById("ghost-name-display");
const serviceDisplay   = document.getElementById("service-name-display");
const terminalOutput   = document.getElementById("terminal-output");
const terminalInput    = document.getElementById("terminal-input");
const ghostImg         = document.getElementById("ghost-img");

const transitionOverlay = document.getElementById("transition-overlay");
let stopUploadSmoke;

// ══════════════════════════════════════════════════════════════════════════════
// UTILITIES
// ══════════════════════════════════════════════════════════════════════════════

function showScreen(screen) {
  stopUploadSmoke?.();
  [screenUpload, screenOuija, screenTerminal].forEach(s => s.style.display = "none");
  screen.style.display = "flex";
  stopUploadSmoke = screen === screenUpload ? GhostFX.playDeskSmoke(uploadMist) : undefined;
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
  startSeance(text);
});

async function startSeance(text) {
  if (seancePending) return;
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
    state.serviceName = data.serviceName;
    state.autopsy     = data.autopsy;
    state.classification = data.classification;

    // Start LLM fetch in parallel while Ouija plays
    prefetchAnalysis();

    await transitionToOuija();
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
// PRE-FETCH ANALYSIS (fires while Ouija plays so it's ready on arrival)
// ══════════════════════════════════════════════════════════════════════════════

function prefetchAnalysis() {
  analysisFetchPromise = fetch(`/api/seance/${state.sessionId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "Explain what happened in this crash and how to prevent it.", mode: "analysis" }),
  })
  .then(r => r.ok ? r.json() : null)
  .catch(() => null);
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 2: OUIJA — delegated to GhostFX.spell()
// ══════════════════════════════════════════════════════════════════════════════

async function transitionToOuija() {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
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

  await transitionToTerminal();
}

// ══════════════════════════════════════════════════════════════════════════════
// TRANSITION: OUIJA → TERMINAL  (candle flicker + CRT power-on)
// ══════════════════════════════════════════════════════════════════════════════

async function transitionToTerminal() {
  // Fade to black
  transitionOverlay.hidden           = false;
  transitionOverlay.style.transition = "opacity 0.5s ease";
  transitionOverlay.style.opacity    = "1";
  await sleep(600);

  // Set up terminal screen while hidden
  ghostNameDisplay.textContent = state.ghostName   || "";
  serviceDisplay.textContent   = state.serviceName || "";

  // Set ghost image to cut version (transparent background)
  try {
    const cutSrc = await GhostFX.cutGhost();
    ghostImg.src = cutSrc;
  } catch {
    // keep original src — won't have transparent bg but won't break
  }

  showScreen(screenTerminal);

  // CRT power-on: start as a horizontal line, then expand
  transitionOverlay.style.transition = "";
  transitionOverlay.style.clipPath   = "inset(49.5% 0 49.5% 0)";
  transitionOverlay.style.opacity    = "1";

  await sleep(300); // static

  transitionOverlay.style.transition = "clip-path 0.8s ease-out, opacity 0.5s ease-out 0.5s";
  transitionOverlay.style.clipPath   = "inset(0% 0 0% 0)";
  transitionOverlay.style.opacity    = "0";
  await sleep(1100);

  transitionOverlay.hidden           = true;
  transitionOverlay.style.transition = "";
  transitionOverlay.style.clipPath   = "";
  transitionOverlay.style.opacity    = "1";

  terminalInput.focus();
  showCodexSummary();
  await showAnalysis();
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 3: TERMINAL
// ══════════════════════════════════════════════════════════════════════════════

function showCodexSummary() {
  printSystem(`${state.ghostName} speaks for ${state.serviceName}.`);
  const classification = state.classification;
  if (!classification) return;
  if (!classification.errors.length) {
    printSystem("The logs had no supported Codex match.");
    return;
  }
  const primaryLabel = classification.source === "deterministic" ? "Log pattern match" : "Codex match";
  classification.errors.forEach(({ category, error, lines }, index) => {
    const label = index === 0 ? primaryLabel : "Also detected";
    printSystem(`${label} — ${category} / ${error} ${lines.map(line => `[L${line}]`).join(" ")}`);
  });
}

async function showAnalysis() {
  let data = null;
  if (analysisFetchPromise) {
    printSystem("Retrieving memories...");
    data = await analysisFetchPromise;
  }

  if (data?.answer && !data.llmFailed) {
    await typewriterPrint(data.answer, data.invalidCitations || []);
  } else {
    printSystem("Chat model unavailable. Showing the parsed evidence.");
    showDeterministicAnalysis();
  }
}

function showDeterministicAnalysis() {
  const a = state.autopsy;
  if (!a) return;
  printGhost("1. WHO I WAS");
  printGhost(`   I was ${state.serviceName}.`);
  printGhost("2. MY FINAL MOMENTS");
  if (a.timeOfDeath) printGhost(`   I died at ${a.timeOfDeath}.`);
  if (a.firstError)  printGhost(`   First error at [L${a.firstError.lineNo}]: ${a.firstError.message}`);
  printGhost("3. WHAT KILLED ME");
  printGhost(`   ${a.rootCause || "Unknown."}`);
  printGhost("4. THE EVIDENCE");
  for (const p of (a.patterns || [])) printGhost(`   ${p.pattern} at lines ${p.lines.join(", ")}`);
  printGhost("5. HOW TO STOP IT HAPPENING AGAIN");
  printGhost("   Reconnect the LLM for specific recommendations. Type 'retry'.");
  printGhost("6. WHAT I CANNOT REMEMBER");
  printGhost("   The LLM was unreachable.");
}

async function typewriterPrint(text, invalidCitations) {
  const lines = text.split("\n");
  for (const line of lines) {
    printGhost(line, invalidCitations);
    await sleep(16);
  }
  animateGhost("speaking");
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
}

function printGhost(text, inv = []) { appendLine("",  "line-prefix-ghost",  text, "line-ghost",  inv); }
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

// ── Ghost animation ────────────────────────────────────────────────────────────

function animateGhost(cls) {
  ghostImg.classList.remove("speaking");
  void ghostImg.offsetWidth;
  ghostImg.classList.add(cls);
  setTimeout(() => ghostImg.classList.remove(cls), 1500);
}

// ── Terminal input ─────────────────────────────────────────────────────────────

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
  if (question.toLowerCase() === "retry") {
    prefetchAnalysis(); await showAnalysis(); return;
  }

  terminalInput.disabled = true;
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
    await typewriterPrint(data.answer, data.invalidCitations || []);
    if (data.invalidCitations?.length)
      printSystem(`Warning: ghost cited invalid lines ${data.invalidCitations.join(", ")}`);
  } catch (err) {
    printError("Connection failed: " + err.message);
  } finally {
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
  state = { sessionId: null, ghostName: null, serviceName: null, autopsy: null, classification: null,
            inputHistory: [], historyIdx: -1 };
  analysisFetchPromise = null;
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
