import type { ParsedLine, Autopsy, RepeatedError, TaggedPattern, DeathPattern } from "./types.js";

// ── Timestamp patterns ───────────────────────────────────────────────────────
const TS_ISO = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/;
const TS_EPOCH_MS = /\b\d{13}\b/;
const TS_SHORT = /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}/;
const TS_APACHE = /\d{2}\/\w{3}\/\d{4}:\d{2}:\d{2}:\d{2}/;

// ── Level patterns ───────────────────────────────────────────────────────────
const LEVEL_RE = /\b(TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRITICAL|SEVERE)\b/i;

// ── Log format patterns ──────────────────────────────────────────────────────

// Java log4j / logback: 2024-01-15 10:23:01,123 ERROR com.example.Service - message
const JAVA_LOG = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}[,.\d]*)\s+(TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL)\s+([\w.$]+)\s+-\s+(.+)$/i;

// Java jul: Jan 15, 2024 10:23:01 AM com.example.Service methodName
const JAVA_JUL = /^(\w{3} \d{1,2}, \d{4} \d{1,2}:\d{2}:\d{2} (?:AM|PM))\s+([\w.]+)\s+\w+\s*$/i;

// Node.js: [2024-01-15T10:23:01.123Z] [ERROR] (service): message
const NODE_BRACKET = /^\[([^\]]+)\]\s+\[([A-Z]+)\]\s+(?:\(([^)]+)\):\s+)?(.+)$/;

// Node.js pino: {"level":30,"time":1705312981123,"msg":"...", ...}
// handled as JSON below

// Python: 2024-01-15 10:23:01,123 - service - ERROR - message
const PYTHON_LOG = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[,.\d]*)\s+-\s+([\w.\-]+)\s+-\s+(ERROR|WARN(?:ING)?|INFO|DEBUG|CRITICAL)\s+-\s+(.+)$/i;

// Python logging basic: ERROR:service:message
const PYTHON_BASIC = /^(TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRITICAL):([^:]+):(.+)$/i;

// Stack frame patterns
const JAVA_FRAME = /^\s+at [\w.$<>[\]]+\([\w.$:]+\)/;
const PYTHON_FRAME = /^\s+File ".+", line \d+/;
const NODE_FRAME = /^\s+at .+\(?.+:\d+:\d+\)?/;
const CAUSED_BY = /^(?:Caused by:|caused by:)/;
const PYTHON_EXCEPTION_LINE = /^(\w+(?:\.\w+)*(?:Error|Exception|Fault|Warning)):\s*(.*)$/;

function extractTimestamp(line: string): string | null {
  for (const re of [TS_ISO, TS_EPOCH_MS, TS_SHORT, TS_APACHE]) {
    const m = line.match(re);
    if (m) return m[0];
  }
  return null;
}

function isStackFrame(raw: string): boolean {
  return (
    JAVA_FRAME.test(raw) ||
    PYTHON_FRAME.test(raw) ||
    NODE_FRAME.test(raw) ||
    CAUSED_BY.test(raw.trim())
  );
}

function tryParseJSON(raw: string): ParsedLine | null {
  if (!raw.trimStart().startsWith("{")) return null;
  try {
    const obj = JSON.parse(raw);
    // Pino / winston JSON
    const level =
      obj.level !== undefined
        ? typeof obj.level === "number"
          ? pinoLevel(obj.level)
          : String(obj.level).toUpperCase()
        : obj.severity
        ? String(obj.severity).toUpperCase()
        : null;
    const timestamp =
      obj.time != null
        ? typeof obj.time === "number"
          ? new Date(obj.time).toISOString()
          : String(obj.time)
        : obj.timestamp ?? obj["@timestamp"] ?? null;
    const sourceField = obj.name ?? obj.service ?? obj.logger;
    const source = typeof sourceField === "string" ? sourceField : null;
    const messageField = obj.msg ?? obj.message ?? obj.MESSAGE ?? obj;
    const message = typeof messageField === "string" ? messageField : JSON.stringify(messageField);
    return { lineNo: 0, timestamp, level, source, message, raw, isStackFrame: false };
  } catch {
    return null;
  }
}

function pinoLevel(n: number): string {
  if (n <= 10) return "TRACE";
  if (n <= 20) return "DEBUG";
  if (n <= 30) return "INFO";
  if (n <= 40) return "WARN";
  if (n <= 50) return "ERROR";
  return "FATAL";
}

export function parseLine(raw: string, lineNo: number): ParsedLine {
  const trimmed = raw.trimEnd();

  // JSON line
  const jsonParsed = tryParseJSON(trimmed);
  if (jsonParsed) {
    return { ...jsonParsed, lineNo, raw: trimmed, isStackFrame: false };
  }

  // Stack frames
  if (isStackFrame(trimmed)) {
    return {
      lineNo,
      timestamp: null,
      level: null,
      source: null,
      message: trimmed.trim(),
      raw: trimmed,
      isStackFrame: true,
    };
  }

  // Java log4j/logback
  let m = trimmed.match(JAVA_LOG);
  if (m) {
    return {
      lineNo,
      timestamp: m[1],
      level: m[2].toUpperCase(),
      source: m[3],
      message: m[4],
      raw: trimmed,
      isStackFrame: false,
    };
  }

  // Node bracket format
  m = trimmed.match(NODE_BRACKET);
  if (m) {
    return {
      lineNo,
      timestamp: m[1],
      level: m[2].toUpperCase(),
      source: m[3] ?? null,
      message: m[4],
      raw: trimmed,
      isStackFrame: false,
    };
  }

  // Python
  m = trimmed.match(PYTHON_LOG);
  if (m) {
    return {
      lineNo,
      timestamp: m[1],
      level: m[3].toUpperCase(),
      source: m[2],
      message: m[4],
      raw: trimmed,
      isStackFrame: false,
    };
  }

  // Python basic
  m = trimmed.match(PYTHON_BASIC);
  if (m) {
    return {
      lineNo,
      timestamp: null,
      level: m[1].toUpperCase(),
      source: m[2],
      message: m[3],
      raw: trimmed,
      isStackFrame: false,
    };
  }

  // Unknown: keep as raw
  const level = trimmed.match(LEVEL_RE);
  const ts = extractTimestamp(trimmed);
  return {
    lineNo,
    timestamp: ts,
    level: level ? level[1].toUpperCase() : null,
    source: null,
    message: trimmed,
    raw: trimmed,
    isStackFrame: false,
  };
}

export function parseLog(text: string): ParsedLine[] {
  const rawLines = text.split(/\r?\n/);
  const parsed: ParsedLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = parseLine(rawLines[i], i + 1);

    // Attach continuation frames to previous entry if it has no level
    if (line.isStackFrame && parsed.length > 0) {
      // Keep as a separate entry with its own lineNo (preserves order and line numbers)
      parsed.push(line);
    } else {
      parsed.push(line);
    }
  }

  return parsed;
}

// ── Autopsy ──────────────────────────────────────────────────────────────────

function extractServiceName(lines: ParsedLine[]): string {
  for (const l of lines) {
    if (l.source) {
      // Take first segment of dotted name (e.g. com.example.warehouse -> warehouse)
      const parts = l.source.split(".");
      return parts[parts.length - 1];
    }
  }
  return "unknown-service";
}

function findRepeated(lines: ParsedLine[]): RepeatedError[] {
  const counts = new Map<string, { count: number; first: number; last: number }>();

  for (const l of lines) {
    if (!l.level || !["ERROR", "FATAL", "CRITICAL", "WARN", "WARNING"].includes(l.level)) continue;
    const key = l.message.slice(0, 120); // normalise long messages
    const existing = counts.get(key);
    if (existing) {
      existing.count++;
      existing.last = l.lineNo;
    } else {
      counts.set(key, { count: 1, first: l.lineNo, last: l.lineNo });
    }
  }

  return Array.from(counts.entries())
    .filter(([, v]) => v.count > 1)
    .map(([msg, v]) => ({ message: msg, count: v.count, firstLine: v.first, lastLine: v.last }))
    .sort((a, b) => b.count - a.count);
}

function findRootCause(lines: ParsedLine[]): string | null {
  // Java: deepest "Caused by:"
  let lastCausedBy: string | null = null;
  for (const l of lines) {
    if (CAUSED_BY.test(l.raw.trim())) {
      lastCausedBy = l.message;
    }
  }
  if (lastCausedBy) return lastCausedBy;

  // Python: last Exception line
  let lastPythonException: string | null = null;
  for (const l of lines) {
    if (PYTHON_EXCEPTION_LINE.test(l.message)) {
      lastPythonException = l.message;
    }
  }
  if (lastPythonException) return lastPythonException;

  // Node: first ERROR with "Error:" in message
  for (const l of lines) {
    if (l.level === "ERROR" && /Error:/i.test(l.message)) return l.message;
  }

  // Fall back to first ERROR/FATAL
  for (const l of lines) {
    if (l.level && ["ERROR", "FATAL", "CRITICAL"].includes(l.level)) return l.message;
  }

  return null;
}

const PATTERN_RULES: { pattern: DeathPattern; re: RegExp }[] = [
  { pattern: "pool_exhaustion", re: /pool\s*(exhaust|timeout|full|saturated|unavailable)|connection\s*pool/i },
  { pattern: "out_of_memory", re: /out\s*of\s*memory|OutOfMemory|heap\s*space|GC\s*overhead|Cannot\s*allocate/i },
  { pattern: "null_reference", re: /NullPointerException|null\s*(reference|pointer)|Cannot\s*read\s*(propert|properties)\s*of\s*(null|undefined)|undefined\s*is\s*not\s*(a\s*function|an?\s*object)|TypeError.*undefined|TypeError.*null/i },
  { pattern: "timeout", re: /timed?\s*out|TimeoutException|ETIMEDOUT|Connection\s*timed?\s*out|deadline\s*exceeded/i },
  { pattern: "connection_refused", re: /Connection\s*refused|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|unable\s*to\s*connect/i },
];

function tagPatterns(lines: ParsedLine[]): TaggedPattern[] {
  const found = new Map<DeathPattern, Set<number>>();

  for (const l of lines) {
    for (const rule of PATTERN_RULES) {
      if (rule.re.test(l.raw)) {
        if (!found.has(rule.pattern)) found.set(rule.pattern, new Set());
        found.get(rule.pattern)!.add(l.lineNo);
      }
    }
  }

  return Array.from(found.entries()).map(([pattern, lineSet]) => ({
    pattern,
    lines: Array.from(lineSet).sort((a, b) => a - b),
  }));
}

export function buildAutopsy(lines: ParsedLine[]): Autopsy & { serviceName: string } {
  const errorLevels = new Set(["ERROR", "FATAL", "CRITICAL"]);

  const firstError =
    lines.find((l) => l.level != null && errorLevels.has(l.level)) ?? null;

  const timeOfDeath =
    [...lines].reverse().find((l) => l.timestamp)?.timestamp ?? null;

  const lastLines = lines.slice(-10);
  const repeated = findRepeated(lines);
  const rootCause = findRootCause(lines);
  const patterns = tagPatterns(lines);
  const serviceName = extractServiceName(lines);

  return { timeOfDeath, firstError, repeated, lastLines, rootCause, patterns, serviceName };
}
