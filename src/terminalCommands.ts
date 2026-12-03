/**
 * F5: Terminal command dispatcher.
 * Parses user input and returns a structured response type.
 */

export type TerminalCommandType =
  | "help"
  | "autopsy"
  | "cause"
  | "line"
  | "banish"
  | "export"
  | "ghost";

export interface TerminalCommand {
  type: TerminalCommandType;
  lineNo?: number;
  raw: string;
}

const COMMANDS: Array<{ cmd: TerminalCommandType; aliases: string[] }> = [
  { cmd: "help", aliases: ["help", "?", "commands"] },
  { cmd: "autopsy", aliases: ["autopsy", "timeline", "errors"] },
  { cmd: "cause", aliases: ["cause", "why", "root"] },
  { cmd: "banish", aliases: ["banish", "clear", "reset", "exit", "quit"] },
  { cmd: "export", aliases: ["export", "certificate", "cert"] },
];

export function parseTerminalInput(input: string): TerminalCommand {
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();

  // line N command
  const lineMatch = lower.match(/^line\s+(\d+)$/);
  if (lineMatch) {
    return { type: "line", lineNo: parseInt(lineMatch[1], 10), raw: trimmed };
  }

  for (const { cmd, aliases } of COMMANDS) {
    if (aliases.some((a) => lower === a)) {
      return { type: cmd, raw: trimmed };
    }
  }

  // Anything else → ghost question
  return { type: "ghost", raw: trimmed };
}

export const HELP_TEXT = `┌─────────────────────────────────────────────┐
│          GHOST DEBUGGER COMMANDS            │
├──────────────┬──────────────────────────────┤
│ help         │ Show this list               │
│ autopsy      │ Timeline and error counts    │
│ cause        │ Root cause + suggested fix   │
│ line <N>     │ Show line N with ±3 context  │
│ export       │ Export death certificate .md │
│ banish       │ Clear session, return home   │
│ <anything>   │ Ask the ghost directly       │
└──────────────┴──────────────────────────────┘`;
