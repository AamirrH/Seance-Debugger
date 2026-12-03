import { describe, it, expect } from "vitest";
import { maskSecrets } from "../src/masker";

describe("maskSecrets", () => {
  it("masks password= key-value pairs", () => {
    const result = maskSecrets("password=supersecret123");
    expect(result).not.toContain("supersecret123");
    expect(result).toContain("[REDACTED]");
  });

  it("masks Bearer tokens", () => {
    const result = maskSecrets("Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    expect(result).not.toContain("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    expect(result).toContain("[REDACTED]");
  });

  it("masks JSON api_key fields", () => {
    const result = maskSecrets(`{"api_key": "sk-abc123def456ghi789jkl012mno345pqr678"}`);
    expect(result).not.toContain("sk-abc123def456ghi789jkl012mno345pqr678");
  });

  it("does not throw on empty string", () => {
    expect(() => maskSecrets("")).not.toThrow();
  });

  it("does not modify plain log lines without secrets", () => {
    const plain = "2024-01-01 12:00:00 INFO  Service started successfully";
    // Should not corrupt the message (no redactions expected)
    const result = maskSecrets(plain);
    expect(typeof result).toBe("string");
    // The key words should still be present
    expect(result).toContain("Service started successfully");
  });

  it("masks AWS-style access key IDs", () => {
    const result = maskSecrets("AKIAIOSFODNN7EXAMPLE is my key");
    expect(result).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });
});
