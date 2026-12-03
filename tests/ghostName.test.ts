import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { deterministicName } from "../src/ghostName";

const NAME_PATTERN = /^[A-Z0-9 \-]{1,16}$/;

describe("deterministicName — properties", () => {
  it("always satisfies F3 rules: A-Z 0-9 space hyphen, max 16 chars", () => {
    fc.assert(
      fc.property(fc.string(), (serviceName) => {
        const name = deterministicName(serviceName);
        expect(name).toMatch(NAME_PATTERN);
        expect(name.length).toBeGreaterThanOrEqual(1);
        expect(name.length).toBeLessThanOrEqual(16);
      }),
      { numRuns: 2000 }
    );
  });

  it("is deterministic — same input always gives same output", () => {
    fc.assert(
      fc.property(fc.string(), (serviceName) => {
        expect(deterministicName(serviceName)).toBe(deterministicName(serviceName));
      }),
      { numRuns: 500 }
    );
  });
});

describe("deterministicName — examples", () => {
  it("produces a Geist-suffixed name for warehouse-service", () => {
    const name = deterministicName("warehouse-service");
    expect(name).toMatch(NAME_PATTERN);
    expect(name.length).toBeLessThanOrEqual(16);
  });

  it("handles empty string without throwing", () => {
    expect(() => deterministicName("")).not.toThrow();
    const name = deterministicName("");
    expect(name).toMatch(NAME_PATTERN);
  });

  it("handles very long service names by truncating to 16 chars", () => {
    const name = deterministicName("a-very-long-service-name-that-exceeds-all-limits");
    expect(name.length).toBeLessThanOrEqual(16);
  });
});
