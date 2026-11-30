import { resilientFetch } from "./resilient-fetch.js";
import { AnthropicProvider } from "./providers/anthropic.js";
import { GeminiProvider } from "./providers/gemini.js";
import { OllamaProvider } from "./providers/ollama.js";
import { OpenAICompatibleProvider } from "./providers/openai-compatible.js";
import type { FetchLike, LLMProvider } from "./types.js";

/**
 * Env keys the factory understands. Everything is optional except the key for the
 * provider you pick. Nothing here is hard-coded to a vendor account.
 */
export interface LLMEnv {
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  /** Per-attempt timeout in ms. Default 120000. */
  LLM_TIMEOUT_MS?: string;
  /** Retries after the first attempt, for transient errors only. Default 2. */
  LLM_MAX_RETRIES?: string;
  OLLAMA_BASE_URL?: string;
  OPENAI_BASE_URL?: string;
  OPENAI_API_KEY?: string;
  OPENAI_JSON_MODE?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_BASE_URL?: string;
}

export const SUPPORTED_PROVIDERS = ["none", "ollama", "openai", "anthropic", "gemini"] as const;
export type ProviderName = (typeof SUPPORTED_PROVIDERS)[number];

/** Small defaults so the out-of-the-box experience works on modest hardware. */
export const DEFAULT_MODELS: Record<Exclude<ProviderName, "none">, string> = {
  ollama: "qwen2.5:3b",
  openai: "gpt-4o-mini",
  anthropic: "claude-haiku-4-5",
  gemini: "gemini-2.5-flash",
};

/**
 * Builds the configured provider. Returns null when LLM_PROVIDER is "none" (the default
 * for a fresh clone), so the API can respond with a clear "LLM not configured" error
 * instead of failing mysteriously.
 */
export function createLLMProvider(env: LLMEnv, baseFetch?: FetchLike): LLMProvider | null {
  const name = ((env.LLM_PROVIDER ?? "none").trim().toLowerCase() || "none") as ProviderName;

  if (!SUPPORTED_PROVIDERS.includes(name)) {
    throw new Error(`Unknown LLM_PROVIDER "${name}". Supported: ${SUPPORTED_PROVIDERS.join(", ")}`);
  }
  if (name === "none") return null;

  const model = env.LLM_MODEL?.trim() || DEFAULT_MODELS[name];

  // Every provider gets the same timeout and retry policy.
  const fetchImpl = resilientFetch(baseFetch ?? ((url, init) => fetch(url, init)), {
    provider: name,
    timeoutMs: positiveInt(env.LLM_TIMEOUT_MS, 120_000),
    retries: positiveInt(env.LLM_MAX_RETRIES, 2, true),
  });

  switch (name) {
    // `||` rather than `??`: a blank line in .env arrives as "" and should fall back to the default.
    case "ollama":
      return new OllamaProvider({
        baseUrl: env.OLLAMA_BASE_URL || "http://localhost:11434",
        model,
        fetchImpl,
      });

    case "openai": {
      return new OpenAICompatibleProvider({
        baseUrl: env.OPENAI_BASE_URL || "https://api.openai.com/v1",
        model,
        apiKey: env.OPENAI_API_KEY || undefined,
        jsonMode: (env.OPENAI_JSON_MODE || "true") !== "false",
        fetchImpl,
      });
    }

    case "anthropic":
      requireKey(name, "ANTHROPIC_API_KEY", env.ANTHROPIC_API_KEY);
      return new AnthropicProvider({
        apiKey: env.ANTHROPIC_API_KEY!,
        model,
        baseUrl: env.ANTHROPIC_BASE_URL || undefined,
        fetchImpl,
      });

    case "gemini":
      requireKey(name, "GEMINI_API_KEY", env.GEMINI_API_KEY);
      return new GeminiProvider({
        apiKey: env.GEMINI_API_KEY!,
        model,
        baseUrl: env.GEMINI_BASE_URL || undefined,
        fetchImpl,
      });
  }
}

/** Parses an env number. `allowZero` lets 0 mean "no retries". Falls back on blank or invalid values. */
function positiveInt(raw: string | undefined, fallback: number, allowZero = false): number {
  const n = Number(raw);
  if (raw === undefined || raw.trim() === "" || !Number.isInteger(n) || n < 0 || (n === 0 && !allowZero)) {
    return fallback;
  }
  return n;
}

function requireKey(provider: string, key: string, value: string | undefined): void {
  if (!value || value.trim() === "") {
    throw new Error(`LLM_PROVIDER=${provider} requires ${key} to be set`);
  }
}
