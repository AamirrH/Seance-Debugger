/**
 * LLM abstraction layer.
 * Provider and key come from environment variables:
 *   LLM_PROVIDER = openai | anthropic | openrouter   (default: openai)
 *   LLM_API_KEY  = <key>
 *   LLM_MODEL    = <model id>                        (optional, provider default used if absent)
 */

export interface LLMOptions {
  maxTokens?: number;
  temperature?: number;
  systemPrompt?: string;
  timeoutMs?: number;
}

export class LLMError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = "LLMError";
  }
}

type Message = { role: "system" | "user" | "assistant"; content: string };

async function fetchJSON(url: string, body: unknown, headers: Record<string, string>, timeoutMs?: number): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new LLMError(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

async function callOpenAI(messages: Message[], opts: LLMOptions): Promise<string> {
  const key = process.env.LLM_API_KEY;
  if (!key) throw new LLMError("LLM_API_KEY not set");
  const model = process.env.LLM_MODEL ?? "gpt-4o-mini";
  const data = (await fetchJSON(
    "https://api.openai.com/v1/chat/completions",
    {
      model,
      messages,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.7,
    },
    { Authorization: `Bearer ${key}` },
    opts.timeoutMs
  )) as { choices: { message: { content: string } }[] };
  return data.choices[0]?.message?.content ?? "";
}

async function callAnthropic(messages: Message[], opts: LLMOptions): Promise<string> {
  const key = process.env.LLM_API_KEY;
  if (!key) throw new LLMError("LLM_API_KEY not set");
  const model = process.env.LLM_MODEL ?? "claude-3-haiku-20240307";

  const system = messages.find((m) => m.role === "system")?.content;
  const userMessages = messages.filter((m) => m.role !== "system");

  const data = (await fetchJSON(
    "https://api.anthropic.com/v1/messages",
    {
      model,
      system,
      messages: userMessages,
      max_tokens: opts.maxTokens ?? 1024,
    },
    {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    opts.timeoutMs
  )) as { content: { type: string; text: string }[] };

  return data.content.find((c) => c.type === "text")?.text ?? "";
}

async function callOpenRouter(messages: Message[], opts: LLMOptions): Promise<string> {
  const key = process.env.LLM_API_KEY;
  if (!key) throw new LLMError("LLM_API_KEY not set");
  const model = process.env.LLM_MODEL ?? "openai/gpt-4o-mini";
  const data = (await fetchJSON(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      model,
      messages,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.7,
    },
    {
      Authorization: `Bearer ${key}`,
      "HTTP-Referer": "https://github.com/terminal-ghost-debugger",
    },
    opts.timeoutMs
  )) as { choices: { message: { content: string } }[] };
  return data.choices[0]?.message?.content ?? "";
}

export async function callLLM(
  userPrompt: string,
  opts: LLMOptions = {}
): Promise<string> {
  const provider = (process.env.LLM_PROVIDER ?? "openai").toLowerCase();
  const messages: Message[] = [];
  if (opts.systemPrompt) messages.push({ role: "system", content: opts.systemPrompt });
  messages.push({ role: "user", content: userPrompt });

  switch (provider) {
    case "anthropic":
      return callAnthropic(messages, opts);
    case "openrouter":
      return callOpenRouter(messages, opts);
    default:
      return callOpenAI(messages, opts);
  }
}
