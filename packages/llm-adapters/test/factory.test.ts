import { describe, expect, it } from "vitest";
import { createLLMProvider, DEFAULT_MODELS } from "../src/factory.js";
import { AnthropicProvider } from "../src/providers/anthropic.js";
import { GeminiProvider } from "../src/providers/gemini.js";
import { OllamaProvider } from "../src/providers/ollama.js";
import { OpenAICompatibleProvider } from "../src/providers/openai-compatible.js";

describe("createLLMProvider", () => {
  it("returns null when no provider is configured (fresh clone default)", () => {
    expect(createLLMProvider({})).toBeNull();
    expect(createLLMProvider({ LLM_PROVIDER: "none" })).toBeNull();
    expect(createLLMProvider({ LLM_PROVIDER: "" })).toBeNull();
  });

  it("builds Ollama with the small default model", () => {
    const p = createLLMProvider({ LLM_PROVIDER: "ollama" });
    expect(p).toBeInstanceOf(OllamaProvider);
    expect(p?.model).toBe(DEFAULT_MODELS.ollama);
  });

  it("honours LLM_MODEL override and is case-insensitive on provider name", () => {
    const p = createLLMProvider({ LLM_PROVIDER: "OLLAMA", LLM_MODEL: "phi3:mini" });
    expect(p?.model).toBe("phi3:mini");
  });

  it("builds an OpenAI-compatible provider that can point at a local server", () => {
    const p = createLLMProvider({
      LLM_PROVIDER: "openai",
      OPENAI_BASE_URL: "http://localhost:1234/v1",
      OPENAI_JSON_MODE: "false",
    });
    expect(p).toBeInstanceOf(OpenAICompatibleProvider);
  });

  it("requires the API key for hosted providers", () => {
    expect(() => createLLMProvider({ LLM_PROVIDER: "anthropic" })).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => createLLMProvider({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "  " })).toThrow(/GEMINI_API_KEY/);
  });

  it("builds Anthropic and Gemini when keys are present", () => {
    expect(createLLMProvider({ LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" })).toBeInstanceOf(AnthropicProvider);
    expect(createLLMProvider({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k" })).toBeInstanceOf(GeminiProvider);
  });

  it("throws on an unknown provider name", () => {
    expect(() => createLLMProvider({ LLM_PROVIDER: "skynet" })).toThrow(/Unknown LLM_PROVIDER/);
  });
});
