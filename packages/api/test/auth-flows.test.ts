import { MongoMemoryServer } from "mongodb-memory-server";
import type { FastifyInstance } from "fastify";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const WEB = "http://localhost:5173";

type FakeGoogle = {
  tokenOk: boolean;
  email: string;
  emailVerified: boolean;
  sub: string;
};

/** Stands in for oauth2.googleapis.com and openidconnect.googleapis.com. */
function fakeGoogle(state: FakeGoogle): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      if (!state.tokenOk) return new Response("nope", { status: 400 });
      return Response.json({ access_token: "google-access-token" });
    }
    if (url.startsWith("https://openidconnect.googleapis.com/v1/userinfo")) {
      return Response.json({
        sub: state.sub,
        email: state.email,
        email_verified: state.emailVerified,
        name: "Google Person",
        picture: "https://img.example/p.png",
      });
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;
}

let mongod: MongoMemoryServer;
let app: FastifyInstance;
let google: FakeGoogle;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 120_000);

afterAll(async () => {
  await app?.close();
  await mongoose.disconnect();
  await mongod?.stop();
});

beforeEach(async () => {
  google = { tokenOk: true, email: "gina@example.com", emailVerified: true, sub: "google-sub-1" };
  await app?.close();
  const config = loadConfig({
    NODE_ENV: "test",
    JWT_SECRET: "auth-flow-test-secret-value",
    WEB_ORIGIN: WEB,
    PUBLIC_API_URL: "http://localhost:4000",
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
  });
  app = await buildApp({ config, llm: null, logger: false, googleFetch: fakeGoogle(google) });
  await app.ready();
  await mongoose.connection.db!.dropDatabase();
});

/** Starts the Google flow and returns the state the API would send to Google. */
async function startGoogleFlow(): Promise<string> {
  const res = await app.inject({ method: "GET", url: "/api/auth/google" });
  expect(res.statusCode).toBe(302);
  const location = new URL(res.headers.location as string);
  expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
  expect(location.searchParams.get("redirect_uri")).toBe("http://localhost:4000/api/auth/google/callback");
  return location.searchParams.get("state")!;
}

function callbackUrl(params: Record<string, string>) {
  return `/api/auth/google/callback?${new URLSearchParams(params).toString()}`;
}

describe("Google SSO", () => {
  it("signs in a new user and hands the session token to the web app via URL fragment", async () => {
    const state = await startGoogleFlow();
    const res = await app.inject({ method: "GET", url: callbackUrl({ code: "abc", state }) });

    expect(res.statusCode).toBe(302);
    const target = new URL(res.headers.location as string);
    expect(target.origin + target.pathname).toBe(`${WEB}/auth/callback`);
    const token = new URLSearchParams(target.hash.slice(1)).get("token");
    expect(token).toBeTruthy();

    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.json()).toMatchObject({ email: "gina@example.com", name: "Google Person" });
  });

  it("links an existing email/password account when Google verifies the same email", async () => {
    // Create the local account first
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "gina@example.com", name: "Gina", password: "password123" },
    });
    const localId = reg.json().user.id;

    const state = await startGoogleFlow();
    const res = await app.inject({ method: "GET", url: callbackUrl({ code: "abc", state }) });
    const token = new URLSearchParams(new URL(res.headers.location as string).hash.slice(1)).get("token");

    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: { authorization: `Bearer ${token}` } });
    expect(me.json().id).toBe(localId);

    // Password login still works after linking
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "gina@example.com", password: "password123" },
    });
    expect(login.statusCode).toBe(200);
  });

  it("refuses an unverified Google email", async () => {
    google.emailVerified = false;
    const state = await startGoogleFlow();
    const res = await app.inject({ method: "GET", url: callbackUrl({ code: "abc", state }) });
    expect(res.headers.location).toBe(`${WEB}/login?error=email_not_verified`);
  });

  it("rejects a tampered or missing state", async () => {
    await startGoogleFlow();
    const forged = await app.inject({ method: "GET", url: callbackUrl({ code: "abc", state: "forged.value.here" }) });
    expect(forged.headers.location).toBe(`${WEB}/login?error=bad_state`);

    const missing = await app.inject({ method: "GET", url: callbackUrl({ code: "abc" }) });
    expect(missing.headers.location).toBe(`${WEB}/login?error=missing_code`);
  });

  it("does not accept a session token as the OAuth state", async () => {
    const session = app.jwt.sign({ sub: "x", email: "a@b.co", purpose: "session" });
    const res = await app.inject({ method: "GET", url: callbackUrl({ code: "abc", state: session }) });
    expect(res.headers.location).toBe(`${WEB}/login?error=bad_state`);
  });

  it("reports a failed token exchange instead of a 500", async () => {
    google.tokenOk = false;
    const state = await startGoogleFlow();
    const res = await app.inject({ method: "GET", url: callbackUrl({ code: "abc", state }) });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`${WEB}/login?error=google_exchange_failed`);
  });

  it("shows a provider error such as access_denied", async () => {
    const res = await app.inject({ method: "GET", url: callbackUrl({ error: "access_denied" }) });
    expect(res.headers.location).toBe(`${WEB}/login?error=access_denied`);
  });
});

describe("session refresh", () => {
  it("issues a fresh token for a valid session", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "refresh@example.com", name: "R", password: "password123" },
    });
    const { token } = reg.json();

    const res = await app.inject({ method: "POST", url: "/api/auth/refresh", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe("refresh@example.com");
    expect(typeof res.json().token).toBe("string");
  });

  it("accepts an empty body sent with a JSON content-type", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "emptybody@example.com", name: "E", password: "password123" },
    });
    const { token } = reg.json();
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/refresh",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    });
    expect(res.statusCode).toBe(200);
  });

  it("still rejects malformed JSON with 400", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(res.statusCode).toBe(400);
  });

  it("refuses refresh without a token", async () => {
    const res = await app.inject({ method: "POST", url: "/api/auth/refresh" });
    expect(res.statusCode).toBe(401);
  });

  it("refuses refresh for a deleted account", async () => {
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "gone@example.com", name: "G", password: "password123" },
    });
    const { token, user } = reg.json();
    await mongoose.connection.db!.collection("users").deleteOne({ _id: new mongoose.Types.ObjectId(user.id) });

    const res = await app.inject({ method: "POST", url: "/api/auth/refresh", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(401);
  });
});
