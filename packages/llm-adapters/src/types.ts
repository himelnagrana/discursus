export interface LLMRequest {
  system: string;
  user: string;
  /** Ask the provider to return a JSON object. Adapters map this to their native JSON mode. */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMResponse {
  text: string;
  provider: string;
  model: string;
}

/**
 * Every LLM backend implements this. Discursus only talks to this interface,
 * so swapping providers is a config change, not a code change.
 */
export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  complete(request: LLMRequest): Promise<LLMResponse>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class LLMError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "LLMError";
  }
}
