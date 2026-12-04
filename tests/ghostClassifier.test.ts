import { beforeEach, describe, expect, it, vi } from "vitest";
import { GHOST_CODEX } from "../src/ghostCodex";
import { classifyGhostErrors } from "../src/ghostClassifier";
import { callLLM } from "../src/llm";
import { maskSecrets } from "../src/masker";
import { buildAutopsy, parseLog } from "../src/parser";
import { SAMPLE_CRASHES } from "../src/sampleCrashes";

vi.mock("../src/llm.js", () => ({ callLLM: vi.fn() }));

const llm = vi.mocked(callLLM);

function classify(text: string) {
  const lines = parseLog(maskSecrets(text));
  const { serviceName, ...autopsy } = buildAutopsy(lines);
  return classifyGhostErrors(lines, autopsy, serviceName);
}

beforeEach(() => { llm.mockReset(); });

describe("Ghost Codex", () => {
  it("contains 60 distinct identities that can be spelled by the board", () => {
    expect(GHOST_CODEX).toHaveLength(60);
    expect(new Set(GHOST_CODEX.map(entry => entry.id)).size).toBe(60);
    expect(new Set(GHOST_CODEX.map(entry => entry.ghostName)).size).toBe(60);
    for (const entry of GHOST_CODEX) expect(entry.ghostName).toMatch(/^[A-Za-z0-9 -]{1,16}$/);
  });

  it("resolves every catalog ID to the supplied name in catalog order", async () => {
    const expectedNames = [
      "Nullshee", "Doppeltype", "Indexwraith", "Stackgeist", "Memnigo", "Leakubus", "Exorcistion", "Assertak",
      "Portcullis", "Portbanshee", "Authdjinn", "Doppelkey", "Constrak", "Deadlockgeist", "Diskendigo", "Corruptichor", "Querylich",
      "Namespectre", "Portwight", "Timeoutraith", "Resetrevenant", "Handjinn", "Pipeling", "Packetshee",
      "Requesthag", "Authvamp", "Forbiden", "Lostwight", "Conflictgeist", "Payloadgorgon", "Ratestorm", "Internlich", "Gatekeeperghoul", "Servicerevenant", "Chronomancer",
      "Cpulich", "Memvampire", "Threadweaver", "Pooltergeist", "Requestraith", "Heapgorgon", "Queuebaba", "Latencydjinn",
      "Credentraith", "Tokenlich", "Sigilwitch", "Permissiondemon", "Ratebanshee", "Crosswitch", "Certrevenant", "Intrudjinn",
      "Bootbanshee", "Healthghoul", "Containlich", "Imagewraith", "Configchangeling", "Accessoni", "Diskwendigo", "Filepoltergeist", "Versiondoppel",
    ];
    const evidence = GHOST_CODEX.map(entry => `ERROR ${entry.category}: ${entry.error}`).join("\n");
    llm.mockResolvedValue(JSON.stringify({ errors: GHOST_CODEX.map((entry, i) => ({ id: entry.id, lines: [i + 1] })) }));
    const result = await classify(evidence);
    expect(result.source).toBe("llm");
    expect(result.errors.map(entry => entry.ghostName)).toEqual(expectedNames);
    expect(result.errors.filter(entry => entry.portrait === "banshee").map(entry => entry.ghostName)).toEqual([
      "Nullshee", "Portbanshee", "Packetshee", "Forbiden", "Ratebanshee", "Bootbanshee",
    ]);
    expect(result.errors.filter(entry => entry.portrait === "wendigo").map(entry => entry.ghostName)).toEqual([
      "Memnigo", "Diskendigo", "Diskwendigo",
    ]);
    expect(result.errors.filter(entry => entry.portrait === "poltergeist").map(entry => entry.ghostName)).toEqual([
      "Stackgeist", "Deadlockgeist", "Conflictgeist", "Pooltergeist", "Filepoltergeist",
    ]);
    expect(result.errors.filter(entry => entry.portrait === "wraith")).toHaveLength(46);
    expect(result.errors.find(entry => entry.ghostName === "Doppeltype")).toMatchObject({
      spiritType: "Doppelgänger", portrait: "wraith",
    });
  });

  it("keeps model order and uses only catalog IDs supported by input lines", async () => {
    llm.mockResolvedValue(JSON.stringify({ errors: [
      { id: "made-up.ghost", lines: [1] },
      { id: "database.deadlock", lines: [100] },
      { id: "application.null-reference", lines: [2, 2, 999, "1"], ghostName: "Impostor" },
      { id: "http.500", lines: [1] },
      { id: "http.500", lines: [2] },
    ] }));
    const result = await classify("ERROR HTTP 500 Internal Server Error token=sensitive-value\nERROR NullPointerException");
    expect(result.source).toBe("llm");
    expect(result.errors.map(({ ghostName, lines }) => [ghostName, lines])).toEqual([
      ["Nullshee", [2]], ["Internlich", [1]],
    ]);
    const [prompt, options] = llm.mock.calls[0];
    expect(prompt).toContain("[REDACTED]");
    expect(prompt).not.toContain("sensitive-value");
    expect(options?.systemPrompt).toContain("network.connection-timeout");
    expect(options?.systemPrompt).toContain("database.connection-timeout");
  });

  it.each([
    ["ERROR PostgreSQL connection refused (ECONNREFUSED)", "Portcullis"],
    ["ERROR upstream socket connection refused (ECONNREFUSED)", "Portwight"],
    ["ERROR jdbc connection timed out", "Portbanshee"],
    ["ERROR socket connection timed out", "Timeoutraith"],
    ["WARN Heap profiler detected a memory leak", "Memvampire"],
    ["ERROR Application memory leak detected", "Leakubus"],
    ["ERROR user role update permission denied", "Permissiondemon"],
    ["ERROR EACCES: permission denied, open '/var/cache/test'", "Accessoni"],
    ['{"level":"ERROR","statusCode":429,"message":"API request rejected"}', "Ratestorm"],
  ])("has a category-aware fallback for %s", async (text, ghostName) => {
    llm.mockRejectedValue(new Error("provider unavailable"));
    const result = await classify(text);
    expect(result.source).toBe("deterministic");
    expect(result.errors[0]).toMatchObject({ ghostName, lines: [1] });
  });

  it.each([
    [SAMPLE_CRASHES[0], "Pooltergeist"],
    [SAMPLE_CRASHES[1], "Nullshee"],
    [SAMPLE_CRASHES[2], "Memnigo"],
  ] as const)("keeps the sample identity when the provider returns malformed JSON", async (sample, ghostName) => {
    llm.mockResolvedValue("not json");
    expect((await classify(sample.text)).errors[0]?.ghostName).toBe(ghostName);
  });

  it("does not assign an error when evidence is absent", async () => {
    llm.mockResolvedValue('{"errors":[{"id":"application.stack-overflow","lines":[500]}]}');
    expect(await classify("INFO Service started successfully")).toEqual({ source: "unclassified", errors: [] });
  });

  it("reserves evidence for a deep cause when many error lines precede it", async () => {
    llm.mockResolvedValue('{"errors":[]}');
    await classify(`${Array.from({ length: 100 }, () => "ERROR downstream failed").join("\n")}\nCaused by: java.lang.NullPointerException`);
    const evidence = JSON.parse(llm.mock.calls[0][0]).evidence;
    expect(evidence).toHaveLength(60);
    expect(evidence).toContainEqual({ line: 101, text: "Caused by: java.lang.NullPointerException" });
  });
});
