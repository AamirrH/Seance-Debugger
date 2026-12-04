// Core shared types

import type { GhostClassification } from "./ghostCodex.js";

export interface ParsedLine {
  lineNo: number;
  timestamp: string | null;
  level: string | null;
  source: string | null;
  message: string;
  raw: string;
  isStackFrame: boolean;
}

export interface RepeatedError {
  message: string;
  count: number;
  firstLine: number;
  lastLine: number;
}

export interface TaggedPattern {
  pattern: DeathPattern;
  lines: number[];
}

export type DeathPattern =
  | "pool_exhaustion"
  | "out_of_memory"
  | "null_reference"
  | "timeout"
  | "connection_refused";

export interface Autopsy {
  timeOfDeath: string | null;
  firstError: ParsedLine | null;
  repeated: RepeatedError[];
  lastLines: ParsedLine[];
  rootCause: string | null;
  patterns: TaggedPattern[];
}

export interface SeanceSession {
  sessionId: string;
  ghostName: string;
  serviceName: string;
  autopsy: Autopsy;
  classification?: GhostClassification;
  chatHistory?: { question: string; answer: string }[];
  lines: ParsedLine[];
  createdAt: Date;
}

export interface AskResponse {
  answer: string;
  citations: number[];
  invalidCitations: number[];
  mood?: "neutral" | "angry" | "sad" | "confused";
}
