import { LLMError, type FetchLike } from "./types.js";

export interface ResilienceOptions {
  /** Provider name, used in error messages */
  provider: string;
  /** Per-attempt timeout. Local models on a small machine can be slow, so the default is generous. */
  timeoutMs?: number;
  /** Extra attempts after the first one, for transient failures only */
  retries?: number;
  /** First backoff delay. Doubles on each retry. */
  baseDelayMs?: number;
}

/** Statuses that are worth another attempt. 4xx client errors are not retried. */
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wraps a fetch with a per-attempt timeout and bounded retries with exponential backoff.
 * Network errors and timeouts surface as LLMError so the API can return 502 consistently.
 */
export function resilientFetch(base: FetchLike, opts: ResilienceOptions): FetchLike {
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const retries = Math.max(0, opts.retries ?? 2);
  const baseDelayMs = opts.baseDelayMs ?? 500;

  return async (url, init = {}) => {
    let lastFailure: string = "unknown error";

    for (let attempt = 0; attempt <= retries; attempt++) {
      const isLast = attempt === retries;
      try {
        const res = await base(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
        if (!RETRYABLE_STATUS.has(res.status) || isLast) return res;

        lastFailure = `HTTP ${res.status}`;
        await res.body?.cancel().catch(() => undefined);
      } catch (err) {
        const name = (err as Error).name;
        lastFailure = name === "TimeoutError" ? `timed out after ${timeoutMs} ms` : (err as Error).message;
        if (isLast) break;
      }

      await sleep(baseDelayMs * 2 ** attempt);
    }

    throw new LLMError(`${opts.provider} request failed after ${retries + 1} attempt(s): ${lastFailure}`, opts.provider);
  };
}
