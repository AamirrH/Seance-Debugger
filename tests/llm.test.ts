import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callLLM, readLLMConfig } from "../src/llm";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  for (const name of ["LLM_PROVIDER", "LLM_API_KEY", "LLM_MODEL", "OPENROUTER_API_KEY", "OPENROUTER_MODEL"]) {
    vi.stubEnv(name, "");
  }
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("LLM transport", () => {
  it("uses the router key, the requested model and separate system messages", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-router-key");
    vi.stubEnv("OPENROUTER_MODEL", "example/selected-model");
    fetchMock.mockResolvedValue(Response.json({ choices: [{ message: { content: "A reply" } }] }));

    expect(await callLLM("test question", { systemPrompt: "Stay in character", maxTokens: 512 })).toBe("A reply");
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(options?.headers).toMatchObject({ Authorization: "Bearer test-router-key" });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      model: "example/selected-model",
      max_completion_tokens: 512,
      messages: [{ role: "system", content: "Stay in character" }, { role: "user", content: "test question" }],
    });
  });

  it("infers OpenRouter from a shared OpenRouter key and protects against mismatched routing", async () => {
    vi.stubEnv("LLM_API_KEY", "sk-or-v1-mock-key");
    expect(readLLMConfig()).toMatchObject({ provider: "openrouter", model: "openai/gpt-4o-mini" });
    vi.stubEnv("LLM_PROVIDER", "openai");
    await expect(callLLM("test")).rejects.toMatchObject({ code: "wrong_provider" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("expands the default OpenAI model alias when using OpenRouter", () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-router-key");
    vi.stubEnv("LLM_MODEL", "gpt-4o-mini");
    expect(readLLMConfig().model).toBe("openai/gpt-4o-mini");
  });

  it.each([401, 402, 429])("reports HTTP %s with a safe message", async status => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-router-key");
    fetchMock.mockResolvedValue(new Response("private upstream details", { status }));
    const codes: Record<number, string> = { 401: "authentication", 402: "credits", 429: "rate_limit" };
    const error = await callLLM("test").catch(error => error);
    expect(error.code).toBe(codes[status]);
    expect(error.message).not.toContain("private upstream details");
  });

  it("handles OpenRouter errors returned inside HTTP 200", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-router-key");
    fetchMock.mockResolvedValue(Response.json({ choices: [{ error: { code: 429 } }] }));
    await expect(callLLM("test")).rejects.toMatchObject({ code: "rate_limit" });
  });
});
