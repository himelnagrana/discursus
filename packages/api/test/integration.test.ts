import { MongoMemoryServer } from "mongodb-memory-server";
import type { LLMProvider, LLMRequest, LLMResponse } from "@discursus/llm-adapters";
import type { FastifyInstance } from "fastify";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

/** Deterministic stand-in for a real model. Returns valid JSON for whichever task is asked. */
class FakeLLM implements LLMProvider {
  readonly name = "fake";
  readonly model = "fake-1";
  async complete(req: LLMRequest): Promise<LLMResponse> {
    const text = req.system.startsWith("You design")
      ? JSON.stringify({
          questions: [
            { content: "Tell me about yourself", category: "warm-up", expectedAnswer: "A short intro" },
            { content: "Describe a hard bug you fixed", category: "deep" },
          ],
        })
      : JSON.stringify({
          summary: "They talked about a project.",
          sentiment: { overall: "positive", notes: "upbeat" },
          insights: ["Clear goals", "Good rapport"],
          scores: { clarity: 8 },
        });
    return { text, provider: this.name, model: this.model };
  }
}

let mongod: MongoMemoryServer;
let app: FastifyInstance;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const config = loadConfig({ NODE_ENV: "test", JWT_SECRET: "integration-test-secret-value" });
  app = await buildApp({ config, llm: new FakeLLM(), logger: false });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await mongoose.disconnect();
  await mongod?.stop();
});

async function register(email: string, name = "Test User") {
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { email, name, password: "password123" },
  });
  expect(res.statusCode).toBe(201);
  return res.json() as { token: string; user: { id: string; email: string } };
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe("end-to-end against a real MongoDB", () => {
  it("register, login and /me", async () => {
    const { token, user } = await register("ana@example.com", "Ana");
    expect(user.email).toBe("ana@example.com");

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "ana@example.com", password: "password123" },
    });
    expect(login.statusCode).toBe(200);

    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: auth(token) });
    expect(me.json()).toMatchObject({ email: "ana@example.com", name: "Ana" });
  });

  it("rejects a wrong password with the same message as an unknown user", async () => {
    await register("bob@example.com", "Bob");
    const wrong = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "bob@example.com", password: "nope-nope" },
    });
    const unknown = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "ghost@example.com", password: "nope-nope" },
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json().message).toBe(unknown.json().message);
  });

  it("rejects duplicate registration", async () => {
    await register("dup@example.com");
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "dup@example.com", name: "Dup", password: "password123" },
    });
    expect(res.statusCode).toBe(409);
  });

  it("manual flow: participants, conversation, Q&A lines, then analysis", async () => {
    const { token } = await register("flow@example.com", "Flow");

    const p1 = await app.inject({
      method: "POST",
      url: "/api/participants",
      headers: auth(token),
      payload: { name: "Sam", role: "Candidate", bio: "Backend dev" },
    });
    const p2 = await app.inject({
      method: "POST",
      url: "/api/participants",
      headers: auth(token),
      payload: { name: "Lee", role: "Interviewer" },
    });
    const sam = p1.json();
    const lee = p2.json();

    const conv = await app.inject({
      method: "POST",
      url: "/api/conversations",
      headers: auth(token),
      payload: { title: "Screen", purpose: "Hiring", type: "interview", participantIds: [sam.id, lee.id] },
    });
    expect(conv.statusCode).toBe(201);
    const convId = conv.json().id;
    expect(conv.json().participantIds).toEqual([sam.id, lee.id]);

    const msgs = await app.inject({
      method: "POST",
      url: `/api/conversations/${convId}/messages`,
      headers: auth(token),
      payload: [
        { speakerLabel: "Lee", participantId: lee.id, role: "questioner", content: "Tell me about yourself?" },
        { speakerLabel: "Sam", participantId: sam.id, role: "responder", content: "I build APIs." },
      ],
    });
    expect(msgs.statusCode).toBe(201);

    const list = await app.inject({ method: "GET", url: `/api/conversations/${convId}/messages`, headers: auth(token) });
    expect(list.json().map((m: { order: number }) => m.order)).toEqual([1, 2]);

    // Appending later continues the order sequence
    await app.inject({
      method: "POST",
      url: `/api/conversations/${convId}/messages`,
      headers: auth(token),
      payload: { speakerLabel: "Lee", content: "Thanks." },
    });
    const after = await app.inject({ method: "GET", url: `/api/conversations/${convId}/messages`, headers: auth(token) });
    expect(after.json().map((m: { order: number }) => m.order)).toEqual([1, 2, 3]);

    const analyze = await app.inject({
      method: "POST",
      url: `/api/conversations/${convId}/analyze`,
      headers: auth(token),
      payload: { types: ["summary", "sentiment", "insights", "scoring"] },
    });
    expect(analyze.statusCode).toBe(201);
    const analyses = analyze.json();
    expect(analyses).toHaveLength(4);
    expect(analyses.find((a: { type: string }) => a.type === "summary").result.summary).toBe("They talked about a project.");
    expect(analyses.find((a: { type: string }) => a.type === "scoring").result.scores).toEqual({ clarity: 8 });
  });

  it("partial PUT keeps untouched fields (no default injection)", async () => {
    const { token } = await register("put@example.com");
    const created = await app.inject({
      method: "POST",
      url: "/api/conversations",
      headers: auth(token),
      payload: { title: "Keep me", purpose: "Important purpose", type: "meeting" },
    });
    const id = created.json().id;

    const updated = await app.inject({
      method: "PUT",
      url: `/api/conversations/${id}`,
      headers: auth(token),
      payload: { status: "completed" },
    });
    expect(updated.json()).toMatchObject({
      title: "Keep me",
      purpose: "Important purpose",
      type: "meeting",
      status: "completed",
    });
  });

  it("imports a transcript and attributes speakers", async () => {
    const { token } = await register("import@example.com");
    const text = "[00:00:01] Alice: Thanks for joining.\nBob (00:00:05): Happy to be here.\nAlice: Let's begin.";
    const res = await app.inject({
      method: "POST",
      url: "/api/conversations/import",
      headers: auth(token),
      payload: { title: "Gemini call", type: "meeting", sourceTool: "Gemini notes", format: "auto", text },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ messageCount: 3, speakers: ["Alice", "Bob"] });
    expect(res.json().conversation).toMatchObject({ source: "import", sourceTool: "Gemini notes", status: "completed" });

    const convId = res.json().conversation.id;
    const msgs = await app.inject({ method: "GET", url: `/api/conversations/${convId}/messages`, headers: auth(token) });
    expect(msgs.json()[1]).toMatchObject({ speakerLabel: "Bob", timestamp: "00:00:05" });
  });

  it("rejects an import that yields no lines", async () => {
    const { token } = await register("empty@example.com");
    const res = await app.inject({
      method: "POST",
      url: "/api/conversations/import",
      headers: auth(token),
      payload: { title: "Blank", text: "   \n  " },
    });
    expect(res.statusCode).toBe(400);
  });

  it("generates and stores a question set", async () => {
    const { token } = await register("questions@example.com");
    const res = await app.inject({
      method: "POST",
      url: "/api/questions/generate",
      headers: auth(token),
      payload: { purpose: "Hiring a backend dev", targetRole: "Backend engineer", count: 2 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().questions.map((q: { order: number }) => q.order)).toEqual([1, 2]);

    const list = await app.inject({ method: "GET", url: "/api/questions/templates", headers: auth(token) });
    expect(list.json()).toHaveLength(1);
  });

  it("isolates data between users", async () => {
    const owner = await register("owner@example.com");
    const intruder = await register("intruder@example.com");

    const conv = await app.inject({
      method: "POST",
      url: "/api/conversations",
      headers: auth(owner.token),
      payload: { title: "Private" },
    });
    const id = conv.json().id;

    const peek = await app.inject({ method: "GET", url: `/api/conversations/${id}`, headers: auth(intruder.token) });
    expect(peek.statusCode).toBe(404);

    const list = await app.inject({ method: "GET", url: "/api/conversations", headers: auth(intruder.token) });
    expect(list.json().find((c: { id: string }) => c.id === id)).toBeUndefined();

    const del = await app.inject({ method: "DELETE", url: `/api/conversations/${id}`, headers: auth(intruder.token) });
    expect(del.statusCode).toBe(404);
  });

  it("deleting a conversation removes its messages and analyses", async () => {
    const { token } = await register("cascade@example.com");
    const conv = await app.inject({
      method: "POST",
      url: "/api/conversations",
      headers: auth(token),
      payload: { title: "Doomed" },
    });
    const id = conv.json().id;
    await app.inject({
      method: "POST",
      url: `/api/conversations/${id}/messages`,
      headers: auth(token),
      payload: { speakerLabel: "A", content: "hello" },
    });
    await app.inject({
      method: "POST",
      url: `/api/conversations/${id}/analyze`,
      headers: auth(token),
      payload: { types: ["summary"] },
    });

    const del = await app.inject({ method: "DELETE", url: `/api/conversations/${id}`, headers: auth(token) });
    expect(del.statusCode).toBe(204);

    const db = mongoose.connection.db!;
    const remainingMsgs = await db.collection("messages").countDocuments({ conversationId: new mongoose.Types.ObjectId(id) });
    const remainingAnalyses = await db
      .collection("analyses")
      .countDocuments({ conversationId: new mongoose.Types.ObjectId(id) });
    expect(remainingMsgs).toBe(0);
    expect(remainingAnalyses).toBe(0);
  });
});
