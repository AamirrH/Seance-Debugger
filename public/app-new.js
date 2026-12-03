/**
 * Terminal Ghost Debugger — Rebuilt UI
 * Screen-by-screen flow: Upload → Ouija → Terminal
 */

"use strict";

// ══════════════════════════════════════════════════════════════════════════════
// STATE
// ══════════════════════════════════════════════════════════════════════════════

let state = {
  sessionId:    null,
  ghostName:    null,
  serviceName:  null,
  autopsy:      null,
  letterMap:    null,
  analysisText: null,   // pre-fetched LLM analysis, ready on terminal open
  inputHistory: [],
  historyIdx:   -1,
};

// Skip flag — set when user clicks Skip on the Ouija screen
let ouijaSkipped = false;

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

const screenOuija    = document.getElementById("screen-ouija");
const ouijaStage     = document.getElementById("ouija-stage");
const ouijaBoardImg  = document.getElementById("ouija-board");
const planchetteWrap = document.getElementById("planchette-wrap");
const planchetteImg  = document.getElementById("planchette-img");
const magnifierEl    = document.getElementById("magnifier");
const nameBanner     = document.getElementById("name-banner");
const skipBtn        = document.getElementById("skip-btn");
const letterHighlight = document.getElementById("letter-highlight");

const screenTerminal   = document.getElementById("screen-terminal");
const ghostNameDisplay = document.getElementById("ghost-name-display");
const serviceDisplay   = document.getElementById("service-name-display");
const terminalOutput   = document.getElementById("terminal-output");
const terminalInput    = document.getElementById("terminal-input");
const ghostImg         = document.getElementById("ghost-img");

const transitionOverlay = document.getElementById("transition-overlay");

// ══════════════════════════════════════════════════════════════════════════════
// UTILITIES
// ══════════════════════════════════════════════════════════════════════════════

function showScreen(screen) {
  [screenUpload, screenOuija, screenTerminal].forEach(s => s.style.display = "none");
  screen.style.display = "flex";
}

function showUploadError(msg) {
  uploadError.textContent = msg;
  uploadError.hidden = false;
}
function clearUploadError() {
  uploadError.hidden = true;
  uploadError.textContent = "";
}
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
dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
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
  if (file.size > 2 * 1024 * 1024) { showUploadError("File exceeds 2 MB limit."); return; }
  const reader = new FileReader();
  reader.onload  = e => startSeance(e.target.result);
  reader.onerror = () => showUploadError("Could not read the file.");
  reader.readAsText(file);
}

summonBtn.addEventListener("click", () => {
  clearUploadError();
  const text = pasteText.value.trim();
  if (!text) { showUploadError("Paste or upload a crash log first."); return; }
  startSeance(text);
});

async function startSeance(text) {
  clearUploadError();
  setLoadingText(true, "Summoning the ghost...");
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

    // Start the LLM analysis fetch in parallel while Ouija plays
    prefetchAnalysis();

    await transitionToOuija();
  } catch (err) {
    setLoadingText(false);
    showUploadError("Connection failed: " + err.message);
  }
}

async function loadSamples() {
  try {
    const res     = await fetch("/api/seance/samples");
    if (!res.ok) return;
    const samples = await res.json();
    sampleLinks.innerHTML = "";
    for (const s of samples) {
      const a = document.createElement("span");
      a.className   = "sample-link";
      a.textContent = s.title;
      a.title       = s.description;
      a.addEventListener("click", () => loadSample(s.id));
      sampleLinks.appendChild(a);
    }
  } catch {}
}

async function loadSample(id) {
  clearUploadError();
  setLoadingText(true, "Loading sample...");
  try {
    const res    = await fetch(`/api/seance/samples/${id}`);
    const sample = await res.json();
    setLoadingText(false);
    await startSeance(sample.text);
  } catch (err) {
    setLoadingText(false);
    showUploadError("Failed to load sample: " + err.message);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// PRE-FETCH LLM ANALYSIS (runs during Ouija animation so it's ready on arrival)
// ══════════════════════════════════════════════════════════════════════════════

let analysisFetchPromise = null;

function prefetchAnalysis() {
  const question = `Give an in-depth analysis of this crash in first person as the ghost of ${state.serviceName}. Use these exact sections in order:
1. WHO I WAS
2. MY FINAL MOMENTS
3. WHAT KILLED ME
4. THE EVIDENCE
5. HOW TO STOP IT HAPPENING AGAIN
6. WHAT I CANNOT REMEMBER

Cite every claim with line numbers as [L42] or [L40-44]. Be thorough and specific. This is the full post-mortem, not a summary.`;

  analysisFetchPromise = fetch(`/api/seance/${state.sessionId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  })
  .then(r => r.json())
  .catch(() => null);
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 2: OUIJA — PLANCHETTE + MAGNIFIER SPELLING ENGINE
// ══════════════════════════════════════════════════════════════════════════════

async function loadLetterMap() {
  if (state.letterMap) return true;
  try {
    const res = await fetch("/letterMap.json");
    if (!res.ok) return false;
    state.letterMap = await res.json();
    return true;
  } catch { return false; }
}

async function transitionToOuija() {
  // Fade to black
  transitionOverlay.style.opacity = "1";
  transitionOverlay.hidden = false;
  await sleep(600);

  showScreen(screenOuija);

  // Fade back in
  transitionOverlay.style.transition = "opacity 0.6s ease";
  transitionOverlay.style.opacity = "0";
  await sleep(650);
  transitionOverlay.hidden = true;
  transitionOverlay.style.transition = "";
  transitionOverlay.style.opacity    = "1";

  // Load letter map
  const mapOk = await loadLetterMap();
  if (!mapOk) {
    showCalibrationError();
    return;
  }

  ouijaSkipped = false;
  await runOuijaAnimation();
  await transitionToTerminal();
}

function showCalibrationError() {
  const msg = document.createElement("div");
  msg.className = "calibration-msg";
  msg.innerHTML = `<p>Letter positions not calibrated.<br>
    Open <a href="/calibrate.html" style="color:#d4af37">/calibrate.html</a>,
    click each letter, and save the JSON as <code>public/letterMap.json</code>.</p>`;
  ouijaStage.appendChild(msg);
}

// ── Core animation ────────────────────────────────────────────────────────────

async function runOuijaAnimation() {
  // The ghost name + GOODBYE sequence
  const name    = (state.ghostName || "GHOST").toUpperCase();
  const letters = [...name, "GOODBYE"];

  // Calculate per-letter timing so whole name takes at most 10 s
  const travelMs = 600;
  const holdMs   = 500;
  const perLetter = travelMs + holdMs;
  const totalMs   = perLetter * letters.length;
  const scale     = totalMs > 10000 ? 10000 / totalMs : 1;
  const travel    = Math.round(travelMs * scale);
  const hold      = Math.round(holdMs   * scale);

  // Position planchette at centre of board to start
  movePlanchetteTo(50, 50, true); // instant

  // Build empty letter spans in banner
  nameBanner.innerHTML = "";
  for (const ch of name) {
    const span = document.createElement("span");
    span.className   = "name-letter";
    span.textContent = ch;
    span.dataset.char = ch;
    nameBanner.appendChild(span);
  }
  // Space before GOODBYE display (handled after loop)

  // Start magnifier rAF loop
  startMagnifierLoop();

  for (let i = 0; i < letters.length; i++) {
    if (ouijaSkipped) break;

    const ch  = letters[i];
    const pos = state.letterMap[ch];

    if (!pos) {
      // Unknown character — still wait the hold period
      await sleep(hold);
      continue;
    }

    // Move planchette (CSS transition handles travel time)
    movePlanchetteTo(pos.x, pos.y, false);
    moveHighlight(pos.x, pos.y);
    letterHighlight.classList.add("active");

    await sleep(travel + hold);
    if (ouijaSkipped) break;

    // Reveal letter in banner after hold
    if (ch !== "GOODBYE") {
      const span = nameBanner.querySelector(`[data-char="${ch}"]:not(.revealed)`);
      if (span) span.classList.add("revealed");
    } else {
      // Show full name for 1.5 s then proceed
      await sleep(1500);
    }

    letterHighlight.classList.remove("active");
  }

  stopMagnifierLoop();

  if (ouijaSkipped) {
    // Instantly reveal full name
    nameBanner.querySelectorAll(".name-letter").forEach(s => s.classList.add("revealed"));
    await sleep(400);
  }
}

// ── Planchette positioning ────────────────────────────────────────────────────

function movePlanchetteTo(xPct, yPct, instant) {
  if (instant) {
    planchetteWrap.style.transition = "none";
  } else {
    planchetteWrap.style.transition = "left 0.6s cubic-bezier(0.45,0.05,0.55,0.95), top 0.6s cubic-bezier(0.45,0.05,0.55,0.95)";
  }
  planchetteWrap.style.left = xPct + "%";
  planchetteWrap.style.top  = yPct + "%";
}

function moveHighlight(xPct, yPct) {
  letterHighlight.style.left = xPct + "%";
  letterHighlight.style.top  = yPct + "%";
}

// ── Magnifier rAF loop ────────────────────────────────────────────────────────
// The magnifier is a child of planchette-wrap. Its position within the wrap
// is fixed (centred on the lens hole). Its background-image mirrors the board
// at 1.8x zoom, with background-position computed so the current board letter
// is in the centre of the circle.

let magRafId = null;

function startMagnifierLoop() {
  const boardUrl = ouijaBoardImg.src;
  magnifierEl.style.backgroundImage = `url('${boardUrl}')`;

  function frame() {
    updateMagnifier();
    magRafId = requestAnimationFrame(frame);
  }
  magRafId = requestAnimationFrame(frame);
}

function stopMagnifierLoop() {
  if (magRafId !== null) { cancelAnimationFrame(magRafId); magRafId = null; }
}

function updateMagnifier() {
  // Stage dimensions
  const stageRect = ouijaStage.getBoundingClientRect();
  const sw = stageRect.width;
  const sh = stageRect.height;

  // Planchette wrap position (its left/top in px)
  const wrapRect = planchetteWrap.getBoundingClientRect();

  // Magnifier size in px (set via CSS; we read it)
  const magRect  = magnifierEl.getBoundingClientRect();
  const magW     = magRect.width;
  const magH     = magRect.height;

  // Current lens centre on the stage (% → px)
  const lensXpx  = wrapRect.left + wrapRect.width  * 0.5 - stageRect.left;
  const lensYpx  = wrapRect.top  + wrapRect.height * 0.6 - stageRect.top;

  // Board image renders at 100% × 100% of the stage (object-fit: contain, same aspect).
  // Because the image and stage share the same 16:9 ratio the image fills the stage exactly.
  const zoom     = 1.8;
  const bgW      = sw * zoom;
  const bgH      = sh * zoom;

  // We want the board pixel at (lensXpx, lensYpx) to be centred in the magnifier.
  // background-position is the offset of the top-left corner of the bg relative to the element.
  const bpX = -(lensXpx * zoom - magW / 2);
  const bpY = -(lensYpx * zoom - magH / 2);

  magnifierEl.style.backgroundSize     = `${bgW}px ${bgH}px`;
  magnifierEl.style.backgroundPosition = `${bpX}px ${bpY}px`;
}

// ── Planchette wrap sizing ─────────────────────────────────────────────────────
// The wrap has width:11% (CSS). We need its height to match the image aspect ratio.
// We set it once the planchette image has loaded.

planchetteImg.addEventListener("load", () => {
  const ratio = planchetteImg.naturalHeight / planchetteImg.naturalWidth;
  // planchette-wrap width is 11% of stage; height must be 11% * ratio
  // We use padding-bottom trick: set padding-bottom = ratio * width
  planchetteWrap.style.paddingBottom = (ratio * 11) + "vw"; // approximation
  // Actually simpler: just let height be auto on the img and set wrap height=auto
  planchetteWrap.style.height = "auto";
});

// Also size the magnifier as a % of stage width
function sizeMagnifier() {
  const sw = ouijaStage.getBoundingClientRect().width;
  if (!sw) return;
  const magPx = Math.round(sw * 0.065); // 6.5% of stage width
  magnifierEl.style.width  = magPx + "px";
  magnifierEl.style.height = magPx + "px";
  // Position it centred on the lens hole: ~50% across, ~55% down the planchette
  const wrapW  = planchetteWrap.getBoundingClientRect().width || (sw * 0.11);
  const wrapH  = planchetteImg.getBoundingClientRect().height || wrapW * 1.6;
  magnifierEl.style.left = (wrapW  * 0.50 - magPx / 2) + "px";
  magnifierEl.style.top  = (wrapH  * 0.55 - magPx / 2) + "px";
  magnifierEl.style.position = "absolute";
}

window.addEventListener("resize", sizeMagnifier);

// Wait for ouija screen to be visible before sizing
const resizeObserver = new ResizeObserver(() => sizeMagnifier());
resizeObserver.observe(ouijaStage);

// ── Skip ──────────────────────────────────────────────────────────────────────

skipBtn.addEventListener("click", () => { ouijaSkipped = true; });

// ══════════════════════════════════════════════════════════════════════════════
// TRANSITION: OUIJA → TERMINAL
// ══════════════════════════════════════════════════════════════════════════════

async function transitionToTerminal() {
  stopMagnifierLoop();

  // Candle-flicker fade to black
  transitionOverlay.hidden = false;
  transitionOverlay.style.transition = "opacity 0.5s ease";
  transitionOverlay.style.opacity    = "1";
  await sleep(600);

  showScreen(screenTerminal);
  ghostNameDisplay.textContent = state.ghostName || "";
  serviceDisplay.textContent   = state.serviceName || "";

  // CRT power-on: start as a horizontal line, then expand
  transitionOverlay.style.transition = "";
  transitionOverlay.style.opacity    = "1";
  transitionOverlay.style.clipPath   = "inset(49.5% 0 49.5% 0)";

  // Tiny static pause
  await sleep(300);

  // Animate the clip-path expanding (like a CRT warming up)
  transitionOverlay.style.transition = "clip-path 0.8s ease-out, opacity 0.4s ease-out 0.6s";
  transitionOverlay.style.clipPath   = "inset(0% 0 0% 0)";
  transitionOverlay.style.opacity    = "0";

  await sleep(1100);
  transitionOverlay.hidden = true;
  transitionOverlay.style.transition = "";
  transitionOverlay.style.clipPath   = "";
  transitionOverlay.style.opacity    = "1";

  terminalInput.focus();
  await showAnalysis();
}

// ══════════════════════════════════════════════════════════════════════════════
// SCREEN 3: TERMINAL
// ══════════════════════════════════════════════════════════════════════════════

async function showAnalysis() {
  printSystem(`The ghost of ${state.serviceName} speaks.`);

  // Wait for the pre-fetched analysis
  let data = null;
  if (analysisFetchPromise) {
    printSystem("Retrieving memories...");
    data = await analysisFetchPromise;
  }

  if (data && data.answer) {
    typewriterPrint(data.answer, data.invalidCitations || []);
  } else {
    // LLM failed — show deterministic fallback
    printSystem("The ghost is silent. Showing what I know.");
    showDeterministicAnalysis();
  }
}

function showDeterministicAnalysis() {
  const a = state.autopsy;
  if (!a) return;

  printGhost("1. WHO I WAS");
  printGhost(`   I was ${state.serviceName}.`);

  printGhost("\n2. MY FINAL MOMENTS");
  if (a.timeOfDeath) printGhost(`   I died at ${a.timeOfDeath}.`);
  if (a.firstError)  printGhost(`   My first error: [L${a.firstError.lineNo}] ${a.firstError.message}`);

  printGhost("\n3. WHAT KILLED ME");
  printGhost(`   ${a.rootCause || "Unknown."}`);

  printGhost("\n4. THE EVIDENCE");
  for (const p of (a.patterns || [])) {
    printGhost(`   ${p.pattern} — lines ${p.lines.join(", ")}`);
  }

  printGhost("\n5. HOW TO STOP IT HAPPENING AGAIN");
  printGhost("   Retry with the LLM connected for specific recommendations.");

  printGhost("\n6. WHAT I CANNOT REMEMBER");
  printGhost("   The LLM was unreachable. Ask me again when it is restored.");

  printSystem("Type 'retry' to fetch the full analysis, or ask a question.");
}

// Typewriter effect — streams the full response line by line
let typewriterActive = false;
let typewriterBuffer = [];

async function typewriterPrint(text, invalidCitations) {
  typewriterActive = true;
  const lines = text.split("\n");

  for (const line of lines) {
    if (!typewriterActive) break;
    printGhost(line, invalidCitations);
    await sleep(18);
  }
  typewriterActive = false;
  animateGhost("speaking");
}

// ── Terminal output ────────────────────────────────────────────────────────────

function appendTerminalLine(prefixChar, prefixClass, text, lineClass, invalidCitations = []) {
  const outer = document.createElement("div");
  outer.className = "terminal-line";

  const pre = document.createElement("span");
  pre.className = "line-prefix " + prefixClass;
  pre.textContent = prefixChar;

  const body = document.createElement("span");
  body.className = "line-content " + lineClass;
  body.innerHTML = formatText(escapeHtml(text), invalidCitations);

  outer.appendChild(pre);
  outer.appendChild(body);
  terminalOutput.appendChild(outer);
  terminalOutput.scrollTop = terminalOutput.scrollHeight;
}

function printGhost(text, inv = [])  { appendTerminalLine("", "line-prefix-ghost",  text, "line-ghost",  inv); }
function printUser(text)             { appendTerminalLine(">", "line-prefix-user",   text, "line-user");       }
function printSystem(text)           { appendTerminalLine("*", "line-prefix-system", text, "line-system");     }
function printError(text)            { appendTerminalLine("!", "line-prefix-system", text, "line-error");      }

function formatText(html, invalid = []) {
  // Highlight [L42] and [L40-44] citations
  return html.replace(/\[L(\d+)(?:-(\d+))?\]/g, (match, from, to) => {
    const n = parseInt(from, 10);
    const cls = (invalid || []).includes(n) ? "citation-invalid" : "citation";
    return `<span class="${cls}">${match}</span>`;
  });
}

// ── Ghost animation ────────────────────────────────────────────────────────────

function animateGhost(type) {
  ghostImg.classList.remove("speaking");
  void ghostImg.offsetWidth;
  if (type) ghostImg.classList.add(type);
  setTimeout(() => ghostImg.classList.remove(type), 1500);
}

// ── Terminal input ─────────────────────────────────────────────────────────────

terminalInput.addEventListener("keydown", async (e) => {
  if (e.key === "Enter") {
    const val = terminalInput.value.trim();
    if (!val) return;
    terminalInput.value = "";
    state.inputHistory.unshift(val);
    state.historyIdx = -1;
    printUser(val);
    await handleTerminalInput(val);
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

async function handleTerminalInput(question) {
  if (question.toLowerCase() === "retry") {
    prefetchAnalysis();
    await showAnalysis();
    return;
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

    if (data.invalidCitations?.length) {
      printSystem(`Warning: ghost cited invalid lines ${data.invalidCitations.join(", ")}`);
    }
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
  a.href     = url;
  a.download = `death-certificate-${state.ghostName || "ghost"}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  printSystem("Death certificate downloaded.");
}

function resetToUpload() {
  state = { sessionId: null, ghostName: null, serviceName: null, autopsy: null,
            letterMap: state.letterMap, analysisText: null, inputHistory: [], historyIdx: -1 };
  analysisFetchPromise = null;
  terminalOutput.innerHTML = "";
  pasteText.value = "";
  clearUploadError();
  showScreen(screenUpload);
}

// ══════════════════════════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════════════════════════

showScreen(screenUpload);
loadSamples();
// Pre-load the letter map so there's no delay when Ouija opens
loadLetterMap();
