/** Server-side provider configuration and completion transport. */

export interface LLMOptions {
  maxTokens?: number;
  temperature?: number;
  systemPrompt?: string;
  timeoutMs?: number;
}

const DEFAULT_MODELS = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-haiku-20240307",
  openrouter: "openai/gpt-4o-mini",
} as const;

const FAILURE_MESSAGES = {
  provider: "Set LLM_PROVIDER to openrouter, openai, or anthropic.",
  missing_key: "The model provider key is missing from the server configuration.",
  wrong_provider: "The OpenRouter key requires LLM_PROVIDER=openrouter.",
  authentication: "The model provider rejected its credentials or access.",
  credits: "The provider reported a credit or spending limit.",
  rate_limit: "The model provider is rate limiting requests. Try again shortly.",
  model: "The model provider rejected the request or could not route to the selected model.",
  timeout: "The model provider timed out.",
  response: "The model provider returned an unusable response.",
  unavailable: "The model provider is temporarily unavailable.",
} as const;

export class LLMError extends Error {
  constructor(public readonly code: keyof typeof FAILURE_MESSAGES) {
    super(FAILURE_MESSAGES[code]);
    this.name = "LLMError";
  }
}

export function readLLMConfig() {
  const sharedKey = process.env.LLM_API_KEY?.trim();
  const routerKey = process.env.OPENROUTER_API_KEY?.trim();
  const provider = process.env.LLM_PROVIDER?.trim().toLowerCase()
    || (routerKey || sharedKey?.startsWith("sk-or-") ? "openrouter" : "openai");

  if (provider !== "openrouter" && provider !== "openai" && provider !== "anthropic") throw new LLMError("provider");
  const key = provider === "openrouter" ? routerKey || sharedKey : sharedKey;
  if (!key) throw new LLMError("missing_key");
  if (provider !== "openrouter" && key.startsWith("sk-or-")) throw new LLMError("wrong_provider");

  const model = process.env.LLM_MODEL?.trim()
    || (provider === "openrouter" ? process.env.OPENROUTER_MODEL?.trim() : undefined)
    || DEFAULT_MODELS[provider];
  const routedModel = provider === "openrouter" && model === DEFAULT_MODELS.openai ? DEFAULT_MODELS.openrouter : model;
  return { provider, key, model: routedModel };
}

function providerError(status: number | string | undefined): LLMError {
  switch (Number(status)) {
    case 401: case 403: return new LLMError("authentication");
    case 402: return new LLMError("credits");
    case 429: return new LLMError("rate_limit");
    case 408: case 504: return new LLMError("timeout");
    case 400: case 404: case 422: return new LLMError("model");
    default: return new LLMError("unavailable");
  }
}

interface ProviderResponse {
  error?: { code?: number | string };
  choices?: { message?: { content?: unknown }; error?: { code?: number | string } }[];
  content?: { type: string; text?: unknown }[];
}

async function fetchJSON(
  url: string, body: object, headers: Record<string, string>, timeoutMs: number
): Promise<ProviderResponse> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
    });
    if (!res.ok) throw providerError(res.status);

    const data = await res.json() as ProviderResponse | null;
    if (!data || typeof data !== "object") throw new LLMError("response");
    const error = data.error ?? data.choices?.[0]?.error;
    if (error) throw providerError(error.code);
    return data;
  } catch (error) {
    if (error instanceof LLMError) throw error;
    if (error instanceof SyntaxError) throw new LLMError("response");
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new LLMError("timeout");
    }
    throw new LLMError("unavailable");
  }
}

export async function callLLM(userPrompt: string, opts: LLMOptions = {}): Promise<string> {
  const { provider, key, model } = readLLMConfig();
  const maxTokens = opts.maxTokens ?? 1024;
  const timeout = opts.timeoutMs ?? 30000;
  const temperature = opts.temperature ?? 0.7;
  const user = { role: "user", content: userPrompt };

  if (provider === "anthropic") {
    const data = await fetchJSON("https://api.anthropic.com/v1/messages", {
      model, system: opts.systemPrompt, messages: [user], max_tokens: maxTokens, temperature,
    }, { "x-api-key": key, "anthropic-version": "2023-06-01" }, timeout);
    return completionText(data.content?.find(item => item.type === "text")?.text);
  }

  const messages = opts.systemPrompt ? [{ role: "system", content: opts.systemPrompt }, user] : [user];
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  const router = provider === "openrouter";
  if (router) headers["X-OpenRouter-Title"] = "Terminal Ghost Debugger";
  const data = await fetchJSON(
    router ? "https://openrouter.ai/api/v1/chat/completions" : "https://api.openai.com/v1/chat/completions",
    { model, messages, max_completion_tokens: maxTokens, temperature },
    headers,
    timeout
  );
  return completionText(data.choices?.[0]?.message?.content);
}

function completionText(content: unknown): string {
  if (typeof content !== "string" || !content.trim()) throw new LLMError("response");
  return content;
}
