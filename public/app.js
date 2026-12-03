/**
 * Terminal Ghost Debugger — Frontend
 * Plain HTML/CSS/JS, no build step.
 */

"use strict";

// ── State ─────────────────────────────────────────────────────────────────
let state = {
  sessionId: null,
  ghostName: null,
  serviceName: null,
  autopsy: null,
  inputHistory: [],
  historyIdx: -1,
};

// ── DOM refs ──────────────────────────────────────────────────────────────
const screenBoard    = document.getElementById("screen-board");
const screenSeance   = document.getElementById("screen-seance");
const dropZone       = document.getElementById("drop-zone");
const fileInput      = document.getElementById("file-input");
const sampleButtons  = document.getElementById("sample-buttons");
const boardError     = document.getElementById("board-error");

const pasteModal     = document.getElementById("paste-modal");
const pasteArea      = document.getElementById("paste-area");
const pasteCancel    = document.getElementById("paste-cancel");
const pasteSubmit    = document.getElementById("paste-submit");
const pasteError     = document.getElementById("paste-error");

const ghostNameDisp  = document.getElementById("ghost-name-display");
const serviceDisp    = document.getElementById("service-name-display");
const termOutput     = document.getElementById("terminal-output");
const termInput      = document.getElementById("terminal-input");
const ghostImg       = document.getElementById("ghost-img");
const planchette     = document.getElementById("planchette-img");
const ghostSpeech    = document.getElementById("ghost-speech");

const loadingOverlay = document.getElementById("loading-overlay");
const loadingText    = document.getElementById("loading-text");

// ── Utilities ─────────────────────────────────────────────────────────────
function showLoading(msg = "Summoning the ghost\u2026") {
  loadingText.textContent = msg;
  loadingOverlay.hidden = false;
}
function hideLoading() { loadingOverlay.hidden = true; }

function showBoardError(msg) {
  boardError.textContent = msg;
  boardError.hidden = false;
}
function clearBoardError() { boardError.hidden = true; boardError.textContent = ""; }

function showPasteError(msg) {
  pasteError.textContent = msg;
  pasteError.hidden = false;
}
function clearPasteError() { pasteError.hidden = true; pasteError.textContent = ""; }

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Wrap [L42] / [L40-44] citations with styled spans
function formatCitations(html, invalid = []) {
  return html.replace(/\[L(\d+)(?:-(\d+))?\]/g, (match, from, to) => {
    const lineNo = parseInt(from, 10);
    const isInvalid = invalid.includes(lineNo);
    const cls = isInvalid ? "citation-invalid" : "citation";
    return `<span class="${cls}">${escapeHtml(match)}</span>`;
  });
}

// ── Screens ───────────────────────────────────────────────────────────────
function showBoard() {
  screenBoard.hidden = false;
  screenBoard.classList.add("active");
  screenSeance.hidden = true;
  state = {
    sessionId: null, ghostName: null, serviceName: null, autopsy: null,
    inputHistory: [], historyIdx: -1,
  };
  clearBoardError();
}

function showSeance(sessionId, ghostName, serviceName, autopsy) {
  state.sessionId  = sessionId;
  state.ghostName  = ghostName;
  state.serviceName = serviceName;
  state.autopsy    = autopsy;

  ghostNameDisp.textContent = ghostName;
  serviceDisp.textContent   = serviceName;
  termOutput.innerHTML = "";

  screenBoard.hidden = true;
  screenBoard.classList.remove("active");
  screenSeance.hidden = false;

  printSystem(`\uD83D\uDC7B The ghost of ${ghostName} has been summoned.`);
  printSystem(`\uD83D\uDC80 Service: ${serviceName}`);
  if (autopsy.timeOfDeath) printSystem(`\uD83D\uDD6F Time of death: ${autopsy.timeOfDeath}`);
  if (autopsy.rootCause)   printInfo(`\uD83D\uDD0D Root cause detected \u2014 type "cause" for details`);
  if (autopsy.patterns && autopsy.patterns.length > 0) {
    printInfo(`\u26A0 Death patterns: ${autopsy.patterns.map(p => p.pattern).join(", ")}`);
  }
  printInfo(`Type "help" for available commands.`);
  termInput.focus();
}

// ── Terminal output helpers ───────────────────────────────────────────────
function appendLine(prefixText, prefixClass, bodyText, bodyClass, invalidCitations = []) {
  const outer = document.createElement("div");
  outer.className = "t-line";

  if (prefixText) {
    const pre = document.createElement("span");
    pre.className = prefixClass;
    pre.textContent = prefixText;
    outer.appendChild(pre);
  }

  const body = document.createElement("span");
  body.className = bodyClass;
  body.innerHTML = formatCitations(escapeHtml(bodyText), invalidCitations);
  outer.appendChild(body);

  termOutput.appendChild(outer);
  termOutput.scrollTop = termOutput.scrollHeight;
}

function printGhost(text, invalidCitations = []) {
  for (const line of text.split("\n")) {
    appendLine("\uD83D\uDC7B", "t-prefix-ghost", line, "t-line-ghost", invalidCitations);
  }
}
function printUser(text)   { appendLine("\u25B6", "t-prefix-user",   text, "t-line-user"); }
function printSystem(text) { appendLine("\u2726", "t-prefix-system", text, "t-line-system"); }
function printInfo(text)   { appendLine("\u00B7", "t-prefix-system", text, "t-line-info"); }
function printError(text)  { appendLine("\u2716", "t-prefix-system", text, "t-line-error"); }

// ── Ghost animation ───────────────────────────────────────────────────────
function animateGhostSpeaking() {
  ghostImg.classList.remove("speaking");
  planchette.classList.remove("active");
  void ghostImg.offsetWidth; // force reflow
  ghostImg.classList.add("speaking");
  planchette.classList.add("active");
  setTimeout(() => {
    ghostImg.classList.remove("speaking");
    planchette.classList.remove("active");
  }, 1400);
}

function showGhostBubble(text) {
  ghostSpeech.textContent = text.length > 120 ? text.slice(0, 117) + "\u2026" : text;
  ghostSpeech.hidden = false;
  setTimeout(() => { ghostSpeech.hidden = true; }, 5000);
}

// ── API calls ─────────────────────────────────────────────────────────────
async function startSeance(text) {
  showLoading("Summoning the ghost\u2026");
  try {
    const res  = await fetch("/api/seance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Server error");
    hideLoading();
    showSeance(data.sessionId, data.ghostName, data.serviceName, data.autopsy);
  } catch (err) {
    hideLoading();
    showBoardError(err.message);
  }
}

async function sendQuestion(question) {
  showLoading("Consulting the ghost\u2026");
  try {
    const res  = await fetch(`/api/seance/${state.sessionId}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const data = await res.json();
    hideLoading();

    if (!res.ok) {
      printError(data.error ?? "Error communicating with the ghost.");
      return;
    }

    if (data.banished) {
      printSystem(data.answer);
      setTimeout(showBoard, 1800);
      return;
    }

    if (data.exportMd) {
      printGhost(data.answer, []);
      downloadMarkdown(data.exportMd);
      return;
    }

    printGhost(data.answer, data.invalidCitations ?? []);

    if (data.invalidCitations && data.invalidCitations.length > 0) {
      printInfo(`\u26A0 Ghost cited invalid lines: ${data.invalidCitations.join(", ")}`);
    }
    if (data.llmFailed) {
      printInfo("\u26A0 Ghost unreachable. Showing deterministic data. Try again.");
    }

    animateGhostSpeaking();
    const firstLine = (data.answer ?? "").split("\n")[0];
    if (firstLine) showGhostBubble(firstLine);

  } catch (err) {
    hideLoading();
    printError("Connection failed: " + err.message);
  }
}

function downloadMarkdown(md) {
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = `death-certificate-${state.ghostName ?? "ghost"}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  printSystem("\uD83D\uDCDC Death certificate downloaded.");
}

// ── Terminal input ────────────────────────────────────────────────────────
termInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const val = termInput.value.trim();
    if (!val) return;
    termInput.value = "";
    state.inputHistory.unshift(val);
    state.historyIdx = -1;
    printUser(val);
    sendQuestion(val);
  } else if (e.key === "ArrowUp") {
    state.historyIdx = Math.min(state.historyIdx + 1, state.inputHistory.length - 1);
    termInput.value  = state.inputHistory[state.historyIdx] ?? "";
    e.preventDefault();
  } else if (e.key === "ArrowDown") {
    state.historyIdx = Math.max(state.historyIdx - 1, -1);
    termInput.value  = state.historyIdx >= 0 ? state.inputHistory[state.historyIdx] : "";
    e.preventDefault();
  }
});

// ── Board interactions ────────────────────────────────────────────────────
dropZone.addEventListener("click", () => {
  clearBoardError();
  pasteArea.value = "";
  clearPasteError();
  pasteModal.hidden = false;
  pasteArea.focus();
});

dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") dropZone.click();
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("drag-over");
});
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  clearBoardError();
  const file = e.dataTransfer.files[0];
  if (file) readFileAndStart(file);
});

fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) readFileAndStart(fileInput.files[0]);
  fileInput.value = "";
});

function readFileAndStart(file) {
  if (file.size > 2 * 1024 * 1024) {
    showBoardError("File exceeds the 2 MB limit.");
    return;
  }
  const reader = new FileReader();
  reader.onload  = (e) => startSeance(e.target.result);
  reader.onerror = ()  => showBoardError("Could not read the file.");
  reader.readAsText(file);
}

pasteCancel.addEventListener("click", () => { pasteModal.hidden = true; clearPasteError(); });
pasteSubmit.addEventListener("click", () => {
  clearPasteError();
  const text = pasteArea.value.trim();
  if (!text) { showPasteError("Please paste some log text first."); return; }
  pasteModal.hidden = true;
  startSeance(text);
});
pasteModal.addEventListener("click", (e) => {
  if (e.target === pasteModal) { pasteModal.hidden = true; clearPasteError(); }
});

// ── Sample crashes ────────────────────────────────────────────────────────
async function loadSamples() {
  try {
    const res = await fetch("/api/seance/samples");
    if (!res.ok) return;
    const samples = await res.json();
    sampleButtons.innerHTML = "";
    for (const s of samples) {
      const btn = document.createElement("button");
      btn.className = "btn-sample";
      btn.textContent = s.title;
      btn.title = s.description;
      btn.addEventListener("click", () => loadSample(s.id));
      sampleButtons.appendChild(btn);
    }
  } catch { /* silent — samples are optional */ }
}

async function loadSample(id) {
  clearBoardError();
  showLoading("Loading sample crash\u2026");
  try {
    const res    = await fetch(`/api/seance/samples/${id}`);
    const sample = await res.json();
    hideLoading();
    await startSeance(sample.text);
  } catch (err) {
    hideLoading();
    showBoardError("Failed to load sample: " + err.message);
  }
}

// ── Init ──────────────────────────────────────────────────────────────────
showBoard();
loadSamples();
