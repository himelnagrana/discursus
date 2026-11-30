import { describe, expect, it } from "vitest";
import { resilientFetch } from "../src/resilient-fetch.js";
import { LLMError, type FetchLike } from "../src/types.js";

/** Returns the given statuses in order, then 200 forever. Counts calls. */
function sequence(statuses: number[]) {
  let calls = 0;
  const base: FetchLike = async () => {
    const status = statuses[calls] ?? 200;
    calls++;
    return new Response("{}", { status });
  };
  return { base, calls: () => calls };
}

const fast = { provider: "test", baseDelayMs: 1 };

describe("resilientFetch", () => {
  it("retries a 503 and then succeeds", async () => {
    const s = sequence([503, 503]);
    const res = await resilientFetch(s.base, { ...fast, retries: 2 })("http://x", {});
    expect(res.status).toBe(200);
    expect(s.calls()).toBe(3);
  });

  it("does not retry client errors", async () => {
    const s = sequence([400]);
    const res = await resilientFetch(s.base, { ...fast, retries: 2 })("http://x", {});
    expect(res.status).toBe(400);
    expect(s.calls()).toBe(1);
  });

  it("returns the last retryable response once retries are exhausted, so the provider reports it", async () => {
    const s = sequence([503, 503, 503, 503]);
    const res = await resilientFetch(s.base, { ...fast, retries: 2 })("http://x", {});
    expect(res.status).toBe(503);
    expect(s.calls()).toBe(3);
  });

  it("turns repeated network errors into LLMError", async () => {
    let calls = 0;
    const base: FetchLike = async () => {
      calls++;
      throw new TypeError("fetch failed");
    };
    const err = await resilientFetch(base, { ...fast, retries: 1 })("http://x", {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LLMError);
    expect((err as LLMError).message).toContain("2 attempt(s)");
    expect(calls).toBe(2);
  });

  it("times out a hung request as LLMError", async () => {
    const hung: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    const err = await resilientFetch(hung, { ...fast, timeoutMs: 20, retries: 0 })("http://x", {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LLMError);
    expect((err as LLMError).message).toContain("timed out after 20 ms");
  });

  it("with retries 0 makes exactly one attempt", async () => {
    const s = sequence([503]);
    const res = await resilientFetch(s.base, { ...fast, retries: 0 })("http://x", {});
    expect(res.status).toBe(503);
    expect(s.calls()).toBe(1);
  });
});
