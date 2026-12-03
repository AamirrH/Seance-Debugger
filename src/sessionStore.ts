import type { SeanceSession } from "./types.js";

/** In-memory session store. Evicts sessions older than 2 hours. */
const TTL_MS = 2 * 60 * 60 * 1000;

const store = new Map<string, SeanceSession>();

export function saveSession(session: SeanceSession): void {
  store.set(session.sessionId, session);
}

export function getSession(sessionId: string): SeanceSession | undefined {
  const s = store.get(sessionId);
  if (!s) return undefined;
  if (Date.now() - s.createdAt.getTime() > TTL_MS) {
    store.delete(sessionId);
    return undefined;
  }
  return s;
}

export function deleteSession(sessionId: string): void {
  store.delete(sessionId);
}
