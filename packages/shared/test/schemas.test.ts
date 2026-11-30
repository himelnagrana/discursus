import { describe, expect, it } from "vitest";
import { ConversationInput, ConversationUpdate, GenerateQuestionsInput, MessageUpdate } from "../src/schemas.js";

describe("ConversationUpdate", () => {
  it("does not inject defaults, so a PUT only touches the fields it sends", () => {
    expect(ConversationUpdate.parse({ title: "New title" })).toEqual({ title: "New title" });
  });

  it("rejects unknown keys", () => {
    expect(() => ConversationUpdate.parse({ title: "x", ownerId: "evil" })).toThrow();
  });
});

describe("MessageUpdate", () => {
  it("keeps role untouched unless provided", () => {
    expect(MessageUpdate.parse({ content: "edited" })).toEqual({ content: "edited" });
  });
});

describe("ConversationInput defaults", () => {
  it("fills type, status, source and participants on create", () => {
    const parsed = ConversationInput.parse({ title: "Screen" });
    expect(parsed).toMatchObject({ type: "interview", status: "draft", source: "manual", participantIds: [], purpose: "" });
  });
});

describe("GenerateQuestionsInput", () => {
  it("defaults count to 10 and expected answers to on", () => {
    const parsed = GenerateQuestionsInput.parse({ purpose: "Hiring", targetRole: "Engineer" });
    expect(parsed.count).toBe(10);
    expect(parsed.includeExpectedAnswers).toBe(true);
  });

  it("caps the question count", () => {
    expect(() => GenerateQuestionsInput.parse({ purpose: "p", targetRole: "r", count: 500 })).toThrow();
  });
});
