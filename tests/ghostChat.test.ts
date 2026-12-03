import { describe, expect, it, vi } from "vitest";
import { askGhost } from "../src/ghostChat";
import { codexError, GHOST_CODEX } from "../src/ghostCodex";
import { callLLM } from "../src/llm";
import { maskSecrets } from "../src/masker";
import { buildAutopsy, parseLog } from "../src/parser";
import type { SeanceSession } from "../src/types";

vi.mock("../src/llm.js", () => ({ callLLM: vi.fn() }));

const lines = parseLog(maskSecrets("ERROR PostgreSQL connection timed out token=example-secret\nERROR HTTP 503 Service Unavailable"));
const { serviceName, ...autopsy } = buildAutopsy(lines);
const primary = codexError(GHOST_CODEX.find(entry => entry.id === "database.connection-timeout")!, [1]);
const symptom = codexError(GHOST_CODEX.find(entry => entry.id === "http.503")!, [2]);
const session: SeanceSession = {
  sessionId: "test",
  ghostName: primary.ghostName,
  serviceName,
  autopsy,
  classification: { source: "llm", errors: [primary, symptom] },
  lines,
  createdAt: new Date(),
};

describe("Codex ghost chat", () => {
  it("carries the chosen ghost and errors into analysis and subsequent questions", async () => {
    const llm = vi.mocked(callLLM);
    llm.mockReset().mockResolvedValue("I could not reach the database [L1]. The API then returned 503 [L2].");
    await askGhost("Explain what happened", session, true);
    expect(await askGhost("What can I change?", session)).toMatchObject({ citations: [1, 2], invalidCitations: [] });

    for (const [prompt, options] of llm.mock.calls) {
      expect(options?.systemPrompt).toContain("You are Portbanshee");
      expect(options?.systemPrompt).toContain("Banshee");
      expect(JSON.parse(prompt).codexErrors).toEqual([
        { category: "Database & storage", error: "Connection Timeout", lines: [1] },
        { category: "API & HTTP errors", error: "503 Service Unavailable", lines: [2] },
      ]);
      expect(prompt).toContain("[REDACTED]");
      expect(prompt).not.toContain("example-secret");
    }
    expect(llm.mock.calls.map(([, options]) => options?.maxTokens)).toEqual([2048, 512]);
  });

  it("flags citations to unsent lines and bounds a malformed range", async () => {
    vi.mocked(callLLM).mockResolvedValueOnce("[L1-2] [L3] [L2-9007199254740991]");
    expect(await askGhost("What happened?", session)).toMatchObject({
      citations: [1, 2, 3], invalidCitations: [2, 3],
    });
  });
});
