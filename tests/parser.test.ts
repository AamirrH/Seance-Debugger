import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { parseLine, parseLog, buildAutopsy } from "../src/parser";

// ── Property-based tests ──────────────────────────────────────────────────

describe("parseLog — properties", () => {
  it("never throws on any string input", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        expect(() => parseLog(input)).not.toThrow();
      }),
      { numRuns: 2000 }
    );
  });

  it("preserves line count (non-empty lines round-trip)", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const rawLines = input.split(/\r?\n/);
        const parsed = parseLog(input);
        // Output line count equals input line count (blank lines become raw entries)
        expect(parsed.length).toBe(rawLines.length);
      }),
      { numRuns: 1000 }
    );
  });

  it("preserves line order — lineNo is strictly ascending", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const parsed = parseLog(input);
        for (let i = 1; i < parsed.length; i++) {
          expect(parsed[i].lineNo).toBeGreaterThan(parsed[i - 1].lineNo);
        }
      }),
      { numRuns: 1000 }
    );
  });

  it("lineNo values are 1-based and contiguous", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const parsed = parseLog(input);
        parsed.forEach((l, idx) => {
          expect(l.lineNo).toBe(idx + 1);
        });
      }),
      { numRuns: 1000 }
    );
  });
});

describe("buildAutopsy — citation validity", () => {
  it("every line number in autopsy patterns exists in the input", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const lines = parseLog(input);
        const lineNos = new Set(lines.map((l) => l.lineNo));
        const { patterns, firstError } = buildAutopsy(lines);

        for (const p of patterns) {
          for (const n of p.lines) {
            expect(lineNos.has(n)).toBe(true);
          }
        }

        if (firstError) {
          expect(lineNos.has(firstError.lineNo)).toBe(true);
        }
      }),
      { numRuns: 1000 }
    );
  });

  it("lastLines are always a subset of the input lines", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const lines = parseLog(input);
        const lineNos = new Set(lines.map((l) => l.lineNo));
        const { lastLines } = buildAutopsy(lines);
        for (const l of lastLines) {
          expect(lineNos.has(l.lineNo)).toBe(true);
        }
      }),
      { numRuns: 1000 }
    );
  });
});

// ── Unit tests for specific log formats ──────────────────────────────────

describe("parseLine — Java log4j format", () => {
  it("parses timestamp, level, source, message", () => {
    const raw = "2024-10-31 23:58:31,220 ERROR com.example.warehouse.db.ConnectionPool - Connection pool exhausted after 30000ms";
    const result = parseLine(raw, 1);
    expect(result.timestamp).toContain("2024-10-31");
    expect(result.level).toBe("ERROR");
    expect(result.source).toBe("com.example.warehouse.db.ConnectionPool");
    expect(result.message).toContain("pool exhausted");
    expect(result.isStackFrame).toBe(false);
  });

  it("flags Java stack frames", () => {
    const raw = "\tat com.zaxxer.hikari.pool.HikariPool.getConnection(HikariPool.java:213)";
    const result = parseLine(raw, 2);
    expect(result.isStackFrame).toBe(true);
  });

  it("flags Caused by as stack frame", () => {
    const raw = "Caused by: java.util.concurrent.TimeoutException: Timeout waiting for idle connection";
    const result = parseLine(raw, 3);
    expect(result.isStackFrame).toBe(true);
  });
});

describe("parseLine — Node.js bracket format", () => {
  it("parses correctly", () => {
    const raw = "[2024-10-31T22:14:00.891Z] [ERROR] (payment-service): TypeError: Cannot read properties of undefined";
    const result = parseLine(raw, 1);
    expect(result.level).toBe("ERROR");
    expect(result.source).toBe("payment-service");
    expect(result.timestamp).toContain("2024-10-31");
  });
});

describe("parseLine — Python log format", () => {
  it("parses Python dash-separated format", () => {
    const raw = "2024-10-31 21:06:03,001 - ml-inference - ERROR - Failed to allocate tensor";
    const result = parseLine(raw, 1);
    expect(result.level).toBe("ERROR");
    expect(result.source).toBe("ml-inference");
    expect(result.message).toContain("allocate tensor");
  });

  it("flags Python traceback lines as stack frames", () => {
    const raw = `  File "/app/inference/batch_runner.py", line 112, in run_batch`;
    const result = parseLine(raw, 2);
    expect(result.isStackFrame).toBe(true);
  });
});

describe("parseLine — JSON / pino format", () => {
  it("parses pino-style JSON", () => {
    const raw = JSON.stringify({ level: 50, time: 1698789600000, name: "api", msg: "Internal error" });
    const result = parseLine(raw, 1);
    expect(result.level).toBe("ERROR");
    expect(result.source).toBe("api");
    expect(result.message).toBe("Internal error");
  });
});

describe("parseLine — unknown text", () => {
  it("keeps raw text without throwing", () => {
    const raw = "some completely unrecognised log line !!!";
    const result = parseLine(raw, 1);
    expect(result.raw).toBe(raw);
    expect(result.lineNo).toBe(1);
  });
});

describe("buildAutopsy — real samples", () => {
  it("detects pool_exhaustion pattern in Java sample", () => {
    const text = [
      "2024-10-31 23:58:01,219 WARN  com.example.warehouse.db.ConnectionPool - Pool is saturated",
      "2024-10-31 23:58:31,220 ERROR com.example.warehouse.db.ConnectionPool - Connection pool exhausted after 30000ms",
      "\tat com.zaxxer.hikari.pool.HikariPool.getConnection(HikariPool.java:213)",
      "Caused by: java.util.concurrent.TimeoutException: Timeout waiting for idle connection",
    ].join("\n");
    const lines = parseLog(text);
    const { patterns } = buildAutopsy(lines);
    expect(patterns.some((p) => p.pattern === "pool_exhaustion")).toBe(true);
  });

  it("detects null_reference pattern in Node sample", () => {
    const text = [
      "[2024-10-31T22:14:00.891Z] [ERROR] (payment-service): TypeError: Cannot read properties of undefined (reading 'secretKey')",
    ].join("\n");
    const lines = parseLog(text);
    const { patterns } = buildAutopsy(lines);
    expect(patterns.some((p) => p.pattern === "null_reference")).toBe(true);
  });

  it("detects out_of_memory pattern in Python sample", () => {
    const text = [
      "2024-10-31 21:06:03,001 - ml-inference - ERROR - Failed to allocate tensor of size [512, 768, 1024]",
      "MemoryError: Cannot allocate tensor of size [512, 768, 1024]: out of memory",
    ].join("\n");
    const lines = parseLog(text);
    const { patterns } = buildAutopsy(lines);
    expect(patterns.some((p) => p.pattern === "out_of_memory")).toBe(true);
  });
});
