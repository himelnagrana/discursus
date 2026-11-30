import { describe, expect, it } from "vitest";
import type { FetchLike } from "../src/types.js";
import { AnthropicProvider } from "../src/providers/anthropic.js";
import { GeminiProvider } from "../src/providers/gemini.js";
import { OllamaProvider } from "../src/providers/ollama.js";
import { OpenAICompatibleProvider } from "../src/providers/openai-compatible.js";

interface Captured {
  url: string;
  init: RequestInit;
}

/** Fake fetch that records the request and returns a canned JSON body. */
function fakeFetch(body: unknown, status = 200): { fetch: FetchLike; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
  return { fetch, calls };
}

const req = { system: "sys", user: "usr", json: true };

describe("OllamaProvider", () => {
  it("posts to /api/chat with json format and returns message content", async () => {
    const { fetch, calls } = fakeFetch({ message: { content: '{"ok":true}' } });
    const p = new OllamaProvider({ baseUrl: "http://ollama:11434/", model: "qwen2.5:3b", fetchImpl: fetch });

    const res = await p.complete(req);

    expect(calls[0].url).toBe("http://ollama:11434/api/chat");
    const body = JSON.parse(calls[0].init.body as string);
    expect(body.model).toBe("qwen2.5:3b");
    expect(body.format).toBe("json");
    expect(body.stream).toBe(false);
    expect(body.messages[0]).toEqual({ role: "system", content: "sys" });
    expect(res.text).toBe('{"ok":true}');
  });
});

describe("OpenAICompatibleProvider", () => {
  it("sends bearer auth and response_format when json and jsonMode are on", async () => {
    const { fetch, calls } = fakeFetch({ choices: [{ message: { content: "hi" } }] });
    const p = new OpenAICompatibleProvider({
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      apiKey: "sk-test",
      fetchImpl: fetch,
    });

    const res = await p.complete(req);

    expect(calls[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    expect(JSON.parse(calls[0].init.body as string).response_format).toEqual({ type: "json_object" });
    expect(res.text).toBe("hi");
  });

  it("omits response_format when jsonMode is disabled and no key is needed for local servers", async () => {
    const { fetch, calls } = fakeFetch({ choices: [{ message: { content: "x" } }] });
    const p = new OpenAICompatibleProvider({
      baseUrl: "http://localhost:1234/v1",
      model: "local",
      jsonMode: false,
      fetchImpl: fetch,
    });

    await p.complete(req);

    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBeUndefined();
    expect(JSON.parse(calls[0].init.body as string).response_format).toBeUndefined();
  });
});

describe("AnthropicProvider", () => {
  it("uses x-api-key, system field and joins text blocks", async () => {
    const { fetch, calls } = fakeFetch({
      content: [
        { type: "text", text: "part1" },
        { type: "tool_use" },
        { type: "text", text: "part2" },
      ],
    });
    const p = new AnthropicProvider({ apiKey: "ak", model: "claude-haiku-4-5", fetchImpl: fetch });

    const res = await p.complete(req);

    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("ak");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(calls[0].init.body as string);
    expect(body.system).toContain("sys");
    expect(body.system).toContain("JSON");
    expect(res.text).toBe("part1part2");
  });
});

describe("GeminiProvider", () => {
  it("sends key in header and requests JSON mime type", async () => {
    const { fetch, calls } = fakeFetch({ candidates: [{ content: { parts: [{ text: "{}" }] } }] });
    const p = new GeminiProvider({ apiKey: "gk", model: "gemini-2.5-flash", fetchImpl: fetch });

    const res = await p.complete(req);

    expect(calls[0].url).toContain("/models/gemini-2.5-flash:generateContent");
    expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe("gk");
    const body = JSON.parse(calls[0].init.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(res.text).toBe("{}");
  });
});

describe("provider error handling", () => {
  it("throws LLMError with status on non-2xx", async () => {
    const { fetch } = fakeFetch({ error: "boom" }, 500);
    const p = new OllamaProvider({ baseUrl: "http://x", model: "m", fetchImpl: fetch });
    await expect(p.complete(req)).rejects.toMatchObject({ name: "LLMError", status: 500, provider: "ollama" });
  });
});
