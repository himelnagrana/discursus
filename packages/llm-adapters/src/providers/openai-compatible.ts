import { LLMError, type FetchLike, type LLMProvider, type LLMRequest, type LLMResponse } from "../types.js";

export interface OpenAICompatibleOptions {
  /** e.g. https://api.openai.com/v1, http://localhost:1234/v1 (LM Studio), https://openrouter.ai/api/v1 */
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** Some local servers reject response_format. Set false to disable JSON mode. */
  jsonMode?: boolean;
  fetchImpl?: FetchLike;
}

/**
 * Any server speaking the OpenAI chat completions API.
 * Covers OpenAI itself plus LM Studio, vLLM, llama.cpp server, OpenRouter, etc.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = "openai";
  readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly jsonMode: boolean;
  private readonly fetchImpl: FetchLike;

  constructor(opts: OpenAICompatibleOptions) {
    this.model = opts.model;
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.apiKey = opts.apiKey;
    this.jsonMode = opts.jsonMode ?? true;
    this.fetchImpl = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;

    const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: this.model,
        temperature: req.temperature ?? 0.2,
        max_tokens: req.maxTokens ?? 2048,
        response_format: req.json && this.jsonMode ? { type: "json_object" } : undefined,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
    });

    if (!res.ok) {
      throw new LLMError(`OpenAI-compatible request failed: ${res.status} ${await res.text()}`, this.name, res.status);
    }

    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content ?? "";
    return { text, provider: this.name, model: this.model };
  }
}
