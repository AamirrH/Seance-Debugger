/**
 * Ghost name generation (F3).
 * Calls the LLM to produce a themed name; falls back to a deterministic pattern.
 */

import { callLLM } from "./llm.js";

const NAME_PATTERN = /^[A-Z0-9 \-]{1,16}$/;

// Fallback nouns for <Noun>Geist pattern
const NOUNS = [
  "Parcel", "Null", "Heap", "Thread", "Packet",
  "Socket", "Memory", "Cache", "Queue", "Stack",
  "Proxy", "Signal", "Token", "Cipher", "Daemon",
];

/** Map a service name to a CamelCase word (best effort). */
function serviceToWord(serviceName: string): string {
  // warehouse-service -> Warehouse
  const parts = serviceName.replace(/[_\-]/g, " ").trim().split(/\s+/);
  const word = parts[0] ?? "Ghost";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function deterministicName(serviceName: string): string {
  const word = serviceToWord(serviceName);
  // Pick a noun from the list based on hash of serviceName for variety
  let hash = 0;
  for (const c of serviceName) hash = (hash * 31 + c.charCodeAt(0)) & 0xffff;
  const noun = NOUNS[hash % NOUNS.length];

  const candidate = `${word}Geist`;
  if (NAME_PATTERN.test(candidate.toUpperCase()) && candidate.length <= 16) {
    return candidate.toUpperCase();
  }
  // Fallback to noun if service word makes it too long
  const shorter = `${noun}Geist`;
  return shorter.toUpperCase().slice(0, 16);
}

function validateName(name: string): boolean {
  return NAME_PATTERN.test(name.trim());
}

export async function generateGhostName(serviceName: string): Promise<string> {
  const prompt = `You are a halloween-themed naming bot. Given a service name, produce a single spooky ghost name.
Rules:
- Use ONLY characters A-Z, 0-9, spaces, hyphens.
- Maximum 16 characters total (including spaces/hyphens).
- Use the pattern <Concept>Geist or <Concept>Wraith or similar ghostly suffix.
- Respond with ONLY the name, no explanation, no quotes.

Service name: ${serviceName}`;

  try {
    const raw = await callLLM(prompt, { maxTokens: 20, temperature: 0.9 });
    const name = raw.trim().toUpperCase().replace(/[^A-Z0-9 \-]/g, "").trim();
    if (validateName(name) && name.length >= 2 && name.length <= 16) {
      return name;
    }
  } catch {
    // LLM failed — fall through to deterministic
  }

  return deterministicName(serviceName);
}

/** Pure deterministic fallback export (used in tests and when LLM is off). */
export { deterministicName };
