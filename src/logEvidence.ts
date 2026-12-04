import type { ParsedLine } from "./types.js";

const ERROR_LEVELS = new Set(["ERROR", "FATAL", "CRITICAL", "SEVERE"]);

/** Select evidence before sorting it into chronological order. */
export function selectContextLines(
  lines: ParsedLine[],
  maxLines = 60,
  preferred: number[] = []
): ParsedLine[] {
  const byNumber = new Map(lines.map(line => [line.lineNo, line]));
  const selected = new Map<number, ParsedLine>();
  const errors = lines.filter(line => ERROR_LEVELS.has(line.level ?? ""));

  function add(line: ParsedLine | undefined): void {
    if (line?.raw.trim() && selected.size < maxLines) selected.set(line.lineNo, line);
  }

  for (const number of preferred) add(byNumber.get(number));
  for (const line of lines.slice(-10)) add(line);
  for (const line of errors) add(line);
  for (const line of lines) {
    if (line.isStackFrame || line.level === "WARN" || line.level === "WARNING") add(line);
  }
  for (const line of errors) {
    if (selected.size >= maxLines) break;
    for (let offset = -3; offset <= 3; offset++) add(byNumber.get(line.lineNo + offset));
  }
  for (const line of lines) {
    if (selected.size >= maxLines) break;
    add(line);
  }

  return [...selected.values()].sort((left, right) => left.lineNo - right.lineNo);
}

export function evidenceForPrompt(lines: ParsedLine[]): { line: number; text: string }[] {
  return lines.map(line => ({ line: line.lineNo, text: line.raw.slice(0, 600) }));
}
