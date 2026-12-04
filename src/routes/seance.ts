import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { maskSecrets } from "../masker.js";
import { parseLog, buildAutopsy } from "../parser.js";
import { classifyGhostErrors } from "../ghostClassifier.js";
import { deterministicName } from "../ghostName.js";
import { askGhost } from "../ghostChat.js";
import { LLMError } from "../llm.js";
import { saveSession, getSession, deleteSession } from "../sessionStore.js";
import { SAMPLE_CRASHES } from "../sampleCrashes.js";
import { parseTerminalInput, HELP_TEXT } from "../terminalCommands.js";
import { generateDeathCertificate } from "../deathCertificate.js";
import type { SeanceSession } from "../types.js";

const router = Router();

// ── POST /api/seance ─────────────────────────────────────────────────────────
router.post("/", async (req: Request, res: Response): Promise<void> => {
  const text: unknown = req.body?.text;

  if (typeof text !== "string" || text.trim() === "") {
    res.status(400).json({ error: "Input is empty." });
    return;
  }

  const byteLength = Buffer.byteLength(text, "utf8");
  if (byteLength > 2 * 1024 * 1024) {
    res.status(400).json({ error: "Input exceeds the 2 MB limit." });
    return;
  }

  // Binary detection: more than 5 % non-printable, non-whitespace bytes
  const nonPrintable = (text.match(/[^\x09\x0a\x0d\x20-\x7e\u00a0-\ufffd]/g) ?? []).length;
  if (nonPrintable / text.length > 0.05) {
    res.status(400).json({ error: "Input appears to be binary data." });
    return;
  }

  const masked = maskSecrets(text);
  const lines = parseLog(masked);
  const { serviceName, ...autopsy } = buildAutopsy(lines);
  const classification = await classifyGhostErrors(lines, autopsy, serviceName);
  const ghostName = classification.errors[0]?.ghostName ?? deterministicName(serviceName);

  const sessionId = uuidv4().replace(/-/g, "").slice(0, 12);
  const session: SeanceSession = {
    sessionId,
    ghostName,
    serviceName,
    autopsy,
    classification,
    lines,
    createdAt: new Date(),
  };
  saveSession(session);

  res.json({
    sessionId,
    ghostName,
    serviceName,
    autopsy,
    classification,
  });
});

// ── GET /api/seance/samples ──────────────────────────────────────────────────
router.get("/samples", (_req: Request, res: Response): void => {
  res.json(
    SAMPLE_CRASHES.map(({ id, title, description }) => ({ id, title, description }))
  );
});

router.get("/samples/:id", (req: Request, res: Response): void => {
  const sample = SAMPLE_CRASHES.find((s) => s.id === req.params.id);
  if (!sample) {
    res.status(404).json({ error: "Sample not found." });
    return;
  }
  res.json(sample);
});

// ── GET /api/seance/:id/lines ────────────────────────────────────────────────
router.get("/:id/lines", (req: Request, res: Response): void => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found or expired." });
    return;
  }

  const from = parseInt((req.query.from as string) ?? "1", 10);
  const to = parseInt((req.query.to as string) ?? String(session.lines.length), 10);

  const slice = session.lines.filter((l) => l.lineNo >= from && l.lineNo <= to);
  res.json({ lines: slice });
});

// ── POST /api/seance/:id/ask ──────────────────────────────────────────────────
router.post("/:id/ask", async (req: Request, res: Response): Promise<void> => {
  const session = getSession(req.params.id);
  if (!session) {
    res.status(404).json({ error: "Session not found or expired." });
    return;
  }

  const question: unknown = req.body?.question;
  if (typeof question !== "string" || question.trim() === "") {
    res.status(400).json({ error: "Question is empty." });
    return;
  }

  // ── F5 terminal command routing ──────────────────────────────────────────
  const cmd = parseTerminalInput(question);

  if (cmd.type === "help") {
    res.json({ answer: HELP_TEXT, citations: [], invalidCitations: [] });
    return;
  }

  if (cmd.type === "banish") {
    deleteSession(session.sessionId);
    res.json({ answer: "BANISHED. The ghost dissolves into the ether. Start a new seance.", citations: [], invalidCitations: [], banished: true });
    return;
  }

  if (cmd.type === "autopsy") {
    const { timeOfDeath, firstError, repeated, patterns } = session.autopsy;
    const lines: string[] = [
      `SERVICE: ${session.serviceName}`,
      `TIME OF DEATH: ${timeOfDeath ?? "unknown"}`,
      `FIRST ERROR: ${firstError ? `[L${firstError.lineNo}] ${firstError.message}` : "none"}`,
    ];
    if (repeated.length > 0) {
      lines.push(`\nREPEATED ERRORS:`);
      for (const r of repeated.slice(0, 5)) {
        lines.push(`  ${r.count}x -- ${r.message.slice(0, 80)} (L${r.firstLine}-L${r.lastLine})`);
      }
    }
    if (patterns.length > 0) {
      lines.push(`\nDEATH PATTERNS:`);
      for (const p of patterns) {
        lines.push(`  ${p.pattern} -- lines ${p.lines.join(", ")}`);
      }
    }
    const classified = session.classification?.errors ?? [];
    if (classified.length > 0) {
      lines.push("\nCODEX ERRORS:");
      for (const entry of classified) lines.push(`  ${entry.category} / ${entry.error} ${entry.lines.map(n => `[L${n}]`).join(" ")}`);
    }
    const citations = [
      ...(firstError ? [firstError.lineNo] : []),
      ...patterns.flatMap((p) => p.lines),
      ...classified.flatMap(entry => entry.lines),
    ];
    res.json({ answer: lines.join("\n"), citations: [...new Set(citations)], invalidCitations: [] });
    return;
  }

  if (cmd.type === "cause") {
    const { rootCause, patterns } = session.autopsy;
    const patternLines = patterns.flatMap((p) => p.lines);
    const primary = session.classification?.errors[0];
    let answer = `ROOT CAUSE: ${rootCause ?? "Unknown — not enough evidence in the logs."}\n`;
    if (primary) answer += `\nCODEX: ${primary.category} / ${primary.error} ${primary.lines.map(n => `[L${n}]`).join(" ")}`;
    if (patterns.length > 0) {
      answer += `\nPATTERN: ${patterns[0].pattern}`;
      answer += getSuggestedFix(patterns[0].pattern);
    }
    res.json({ answer, citations: [...new Set([...(primary?.lines ?? []), ...patternLines.slice(0, 10)])], invalidCitations: [] });
    return;
  }

  if (cmd.type === "line") {
    const lineNo = cmd.lineNo!;
    const context = session.lines.filter(
      (l) => l.lineNo >= lineNo - 3 && l.lineNo <= lineNo + 3
    );
    if (context.length === 0) {
      res.status(404).json({ error: `Line ${lineNo} not found in session.` });
      return;
    }
    const answer = context.map((l) => `${l.lineNo === lineNo ? "▶" : " "} L${l.lineNo}: ${l.raw}`).join("\n");
    res.json({ answer, citations: [lineNo], invalidCitations: [] });
    return;
  }

  if (cmd.type === "export") {
    const md = generateDeathCertificate(session);
    res.json({ answer: md, citations: [], invalidCitations: [], exportMd: md });
    return;
  }

  // Ghost question (F4)
  // Detect the structured opening analysis question (pre-fetched during Ouija screen)
  const normalizedQuestion = question.toLowerCase();
  const isAnalysis = req.body?.mode === "analysis"
    || (normalizedQuestion.includes("who i was") && normalizedQuestion.includes("what killed me"));
  try {
    const response = await askGhost(question, session, isAnalysis);
    res.json(response);
  } catch (error) {
    // LLM failed — return deterministic autopsy with retry hint
    const providerNotice = error instanceof LLMError ? error.message : "The chat model could not complete the reply.";
    const { rootCause, firstError, patterns } = session.autopsy;
    const primary = session.classification?.errors[0];
    const answer = [
      providerNotice,
      `Here is the recorded evidence for ${session.ghostName}.`,
      primary ? `${primary.category} / ${primary.error} ${primary.lines.map(n => `[L${n}]`).join(" ")}` : "",
      `Root cause: ${rootCause ?? "unknown"}`,
      firstError ? `First error at [L${firstError.lineNo}]: ${firstError.message}` : "",
      patterns.length > 0 ? `Patterns: ${patterns.map((p) => p.pattern).join(", ")}` : "",
      `\nRetry by asking your question again.`,
    ].filter(Boolean).join("\n");

    const citations = [...new Set([...(primary?.lines ?? []), ...(firstError ? [firstError.lineNo] : [])])];
    res.json({ answer, citations, invalidCitations: [], llmFailed: true, providerNotice, mood: "confused" });
  }
});

function getSuggestedFix(pattern: string): string {
  const fixes: Record<string, string> = {
    pool_exhaustion: "\nFIX: Increase pool size, reduce connection hold time, or add a connection queue with backpressure.",
    out_of_memory: "\nFIX: Reduce batch size, add streaming, increase heap (-Xmx / --max-old-space-size), or profile for leaks.",
    null_reference: "\nFIX: Add null/undefined guards before property access. Check config reload order after deploys.",
    timeout: "\nFIX: Increase timeout thresholds, add circuit breakers, or investigate downstream latency.",
    connection_refused: "\nFIX: Verify downstream service is running and reachable. Check firewall rules and DNS.",
  };
  return fixes[pattern] ?? "";
}

export default router;
