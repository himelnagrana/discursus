import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

let app: FastifyInstance;

beforeAll(async () => {
  const config = loadConfig({ NODE_ENV: "test", JWT_SECRET: "test-secret-that-is-long-enough" });
  // llm: null -> the "not configured" path is exercised; no network needed
  app = await buildApp({ config, llm: null, logger: false });
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("API surface without a database", () => {
  it("serves health", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it("rejects protected routes without a token", async () => {
    for (const url of ["/api/participants", "/api/conversations", "/api/llm/status", "/api/auth/me"]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode, url).toBe(401);
    }
  });

  it("rejects a forged token", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/participants",
      headers: { authorization: "Bearer not.a.jwt" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("refuses Google login when not configured", async () => {
    const res = await app.inject({ method: "GET", url: "/api/auth/google" });
    expect(res.statusCode).toBe(404);
  });

  it("refuses analysis when no LLM is configured", async () => {
    const token = app.jwt.sign({ sub: "000000000000000000000001", email: "a@b.co", purpose: "session" });
    const res = await app.inject({
      method: "POST",
      url: "/api/conversations/000000000000000000000002/analyze",
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: "llm_unavailable" });
  });

  it("reports LLM status as not configured", async () => {
    const token = app.jwt.sign({ sub: "000000000000000000000001", email: "a@b.co", purpose: "session" });
    const res = await app.inject({
      method: "GET",
      url: "/api/llm/status",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.json()).toEqual({ configured: false, provider: "none", model: null });
  });

  it("does not accept an oauth-state token as a session", async () => {
    const stateToken = app.jwt.sign({ sub: "x", email: "", purpose: "oauth-state", nonce: "n" });
    const res = await app.inject({
      method: "GET",
      url: "/api/participants",
      headers: { authorization: `Bearer ${stateToken}` },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("password hashing", () => {
  it("verifies the right password and rejects the wrong one", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("wrong password", hash)).toBe(false);
  });

  it("produces different hashes for the same password (salted)", async () => {
    const a = await hashPassword("same-password");
    const b = await hashPassword("same-password");
    expect(a).not.toBe(b);
  });

  it("rejects malformed stored hashes", async () => {
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
});

describe("config", () => {
  it("refuses production start with the default JWT secret", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/default JWT_SECRET/);
  });

  it("rejects a too-short JWT secret", () => {
    expect(() => loadConfig({ JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  });
});
