/**
 * Deterministic name for logs with no supported Codex classification.
 */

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

export function deterministicName(serviceName: string): string {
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
