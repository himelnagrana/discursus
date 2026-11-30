import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, api, tokenStore, UNAUTHORIZED_EVENT } from "../src/api";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("api client", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the bearer token when one is stored", async () => {
    tokenStore.set("abc.def.ghi");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ ok: true }));

    await api("GET", "/participants");

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/participants");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer abc.def.ghi");
  });

  it("maps API error bodies to ApiRequestError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ error: "validation_error", message: "title: Required" }, 400),
    );

    const err = await api("POST", "/conversations", {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 400, code: "validation_error", message: "title: Required" });
  });

  it("broadcasts unauthorized when a stored token is rejected", async () => {
    tokenStore.set("expired");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ error: "unauthorized" }, 401));
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);

    await expect(api("GET", "/auth/me")).rejects.toBeInstanceOf(ApiRequestError);
    expect(listener).toHaveBeenCalledTimes(1);

    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it("does not broadcast unauthorized for anonymous calls such as login", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ error: "invalid_credentials" }, 401));
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);

    await expect(api("POST", "/auth/login", { email: "a@b.co", password: "x" })).rejects.toBeInstanceOf(ApiRequestError);
    expect(listener).not.toHaveBeenCalled();

    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});
