import { LLMError, type FetchLike, type LLMProvider, type LLMRequest, type LLMResponse } from "../types.js";

export interface OllamaOptions {
  baseUrl: string;
  model: string;
  fetchImpl?: FetchLike;
}

/** Local models via Ollama (https://ollama.com). Default for the open-source setup. */
export class OllamaProvider implements LLMProvider {
  readonly name = "ollama";
  readonly model: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(opts: OllamaOptions) {
    this.model = opts.model;
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.fetchImpl = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    const res = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        format: req.json ? "json" : undefined,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        options: {
          temperature: req.temperature ?? 0.2,
          num_predict: req.maxTokens ?? 2048,
        },
      }),
    });

    if (!res.ok) {
      throw new LLMError(`Ollama request failed: ${res.status} ${await res.text()}`, this.name, res.status);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    const text = data.message?.content ?? "";
    return { text, provider: this.name, model: this.model };
  }
}
