import { beforeEach, describe, expect, it, vi } from "vitest";
import { askGhost } from "../src/ghostChat";
import { codexError, GHOST_CODEX } from "../src/ghostCodex";
import { callLLM } from "../src/llm";
import { maskSecrets } from "../src/masker";
import { buildAutopsy, parseLog } from "../src/parser";
import type { SeanceSession } from "../src/types";

vi.mock("../src/llm.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/llm")>(),
  callLLM: vi.fn(),
}));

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

beforeEach(() => {
  session.chatHistory = [];
  vi.mocked(callLLM).mockReset();
});

describe("Codex ghost chat", () => {
  it("carries the chosen ghost and errors into analysis and subsequent questions", async () => {
    const llm = vi.mocked(callLLM);
    llm.mockReset().mockResolvedValue("I could not reach the database [L1]. The API then returned 503 [L2].");
    await askGhost("Explain what happened", session, true);
    expect(await askGhost("What can I change?", session)).toMatchObject({ citations: [1, 2], invalidCitations: [] });

    for (const [prompt, options] of llm.mock.calls) {
      expect(options?.systemPrompt).toContain("You are Portbanshee");
      expect(options?.systemPrompt).toContain("Your spirit type is Banshee.");
      expect(options?.systemPrompt).toContain("You were summoned by the primary error: Connection Timeout (Database & storage)");
      expect(JSON.parse(prompt).codexErrors).toEqual([
        { category: "Database & storage", error: "Connection Timeout", lines: [1] },
        { category: "API & HTTP errors", error: "503 Service Unavailable", lines: [2] },
      ]);
      expect(prompt).toContain("[REDACTED]");
      expect(prompt).not.toContain("example-secret");
    }
    const [analysis, followUp] = llm.mock.calls.map(([, options]) => options?.systemPrompt);
    expect(analysis).toContain("Use these six sections in order");
    expect(followUp).toContain("Answer only the current question");
    expect(followUp).toContain("one or two short sentences");
    expect(followUp).not.toContain("Use these six sections in order");
    expect(llm.mock.calls.map(([, options]) => options?.maxTokens)).toEqual([2048, 512]);
  });

  it.each([
    ["application.out-of-memory", "Memnigo", "Wendigo"],
    ["performance.connection-pool-exhaustion", "Pooltergeist", "Poltergeist"],
    ["application.index-out-of-bounds", "Indexwraith", "Wraith"],
    ["http.403", "Forbiden", "Banshee"],
    ["application.unhandled-exception", "Exorcistion", "Exorcism spirit"],
    ["database.connection-refused", "Portcullis", "Gate spirit"],
    ["database.data-corruption", "Corruptichor", "Ichor spirit"],
    ["performance.thread-pool-exhaustion", "Threadweaver", "Fate-weaving spirit"],
  ])("gives %s its Codex name and spirit type", async (id, ghostName, spiritType) => {
    const entry = codexError(GHOST_CODEX.find(rule => rule.id === id)!, [1]);
    const llm = vi.mocked(callLLM).mockResolvedValue("I know what I am.");
    await askGhost("What kind of ghost are you?", {
      ...session,
      ghostName: entry.ghostName,
      classification: { source: "deterministic", errors: [entry] },
    });
    expect(llm.mock.calls[0][1]?.systemPrompt).toContain(`You are ${ghostName}. Your spirit type is ${spiritType}.`);
  });

  it("gives an unclassified spirit the default Wraith identity", async () => {
    const llm = vi.mocked(callLLM).mockResolvedValue("I am a Wraith.");
    await askGhost("What are you?", {
      ...session,
      ghostName: "PARCELGEIST",
      classification: { source: "unclassified", errors: [] },
    });
    expect(llm.mock.calls[0][1]?.systemPrompt).toContain("You are PARCELGEIST. Your spirit type is Wraith.");
  });

  it("flags citations to unsent lines and bounds a malformed range", async () => {
    vi.mocked(callLLM).mockResolvedValueOnce("[L1-2] [L3] [L2-9007199254740991]");
    expect(await askGhost("What happened?", session)).toMatchObject({
      citations: [1, 2, 3], invalidCitations: [2, 3],
    });
  });

  it("sets the portrait mood and grounds follow-ups in a bounded, redacted history", async () => {
    const llm = vi.mocked(callLLM);
    llm.mockResolvedValue('{"answer":"I saw the database connection time out [L1].","mood":"sad"}');
    expect(await askGhost("What happened? token=demo-question-secret", session)).toMatchObject({ mood: "sad", citations: [1] });
    expect(JSON.parse(llm.mock.calls[0][0]).question).not.toContain("demo-question-secret");
    expect(llm.mock.calls[0][1]?.systemPrompt).toContain("Answer greetings naturally");
    for (const prompt of ["Why?", "Where?", "When?", "Can I fix it?", "How?"]) await askGhost(prompt, session);
    const { recentConversation } = JSON.parse(llm.mock.calls[5][0]);
    expect(recentConversation).toHaveLength(4);
    expect(recentConversation[3].question).toBe("Can I fix it?");
    expect(session.chatHistory).toHaveLength(4);
  });

  it("uses neutral mood for invalid mood labels and prose-only replies", async () => {
    const llm = vi.mocked(callLLM);
    llm.mockResolvedValueOnce('```json\n{"answer":"I am still here.","mood":"surprised"}\n```');
    llm.mockResolvedValueOnce("I can revisit those logs.");
    expect(await askGhost("Hey", session)).toMatchObject({ answer: "I am still here.", mood: "neutral" });
    expect(await askGhost("Are you there?", session)).toMatchObject({ answer: "I can revisit those logs.", mood: "neutral" });
  });

  it("lets the API use parsed evidence when structured replies are unusable", async () => {
    vi.mocked(callLLM).mockResolvedValueOnce('{"mood":"angry"}');
    await expect(askGhost("What happened?", session)).rejects.toMatchObject({ code: "response" });
    expect(session.chatHistory).toEqual([]);
  });
});
