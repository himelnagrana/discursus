import { describe, expect, it } from "vitest";
import { analyzeConversation, buildTranscriptBlock, generateQuestions, LLMError, type LLMProvider, type LLMRequest } from "../src/index.js";
import { extractJson } from "../src/json.js";

/** Scripted provider: returns the given text and records what it was asked. */
function scripted(text: string): LLMProvider & { seen: LLMRequest[] } {
  const seen: LLMRequest[] = [];
  return {
    name: "fake",
    model: "fake-1",
    seen,
    async complete(r) {
      seen.push(r);
      return { text, provider: "fake", model: "fake-1" };
    },
  };
}

describe("extractJson", () => {
  it("parses plain JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });

  it("strips code fences", () => {
    expect(extractJson('Here you go:\n```json\n{"a":2}\n```')).toEqual({ a: 2 });
  });

  it("finds the first balanced object inside prose, ignoring braces in strings", () => {
    const raw = 'Sure! {"summary":"use } carefully","n":{"x":1}} thanks';
    expect(extractJson(raw)).toEqual({ summary: "use } carefully", n: { x: 1 } });
  });

  it("throws when there is no JSON at all", () => {
    expect(() => extractJson("no json here")).toThrow();
  });
});

describe("buildTranscriptBlock", () => {
  it("numbers lines and shows roles when known", () => {
    const block = buildTranscriptBlock([
      { order: 1, speaker: "Ana", role: "questioner", content: "Why?" },
      { order: 2, speaker: "Ben", role: "other", content: "Because." },
    ]);
    expect(block).toBe("[1] Ana (questioner): Why?\n[2] Ben: Because.");
  });
});

describe("analyzeConversation", () => {
  const lines = [{ order: 1, speaker: "Ana", role: "other", content: "Hello" }];

  it("validates and returns the parsed analysis", async () => {
    const provider = scripted('{"summary":"A greeting.","insights":["friendly"]}');
    const out = await analyzeConversation(provider, lines, {
      title: "t",
      purpose: "p",
      types: ["summary", "insights"],
    });
    expect(out.result.summary).toBe("A greeting.");
    expect(out.result.insights).toEqual(["friendly"]);
    expect(provider.seen[0].json).toBe(true);
    expect(provider.seen[0].user).toContain("[1] Ana: Hello");
  });

  it("asks only for the requested analysis types", async () => {
    const provider = scripted('{"summary":"x"}');
    await analyzeConversation(provider, lines, { title: "t", purpose: "", types: ["summary"] });
    expect(provider.seen[0].system).toContain("summary");
    expect(provider.seen[0].system).not.toContain("sentiment");
  });

  it("raises LLMError when the output does not match the schema", async () => {
    const provider = scripted('{"sentiment":{"overall":"ecstatic"}}');
    await expect(
      analyzeConversation(provider, lines, { title: "t", purpose: "", types: ["sentiment"] }),
    ).rejects.toBeInstanceOf(LLMError);
  });

  it("raises LLMError when the output is not JSON", async () => {
    const provider = scripted("I cannot do that");
    await expect(
      analyzeConversation(provider, lines, { title: "t", purpose: "", types: ["summary"] }),
    ).rejects.toBeInstanceOf(LLMError);
  });
});

describe("generateQuestions", () => {
  const base = {
    purpose: "Senior backend role screen",
    targetRole: "Candidate",
    participantProfile: "Name: Sam\nRole: Engineer",
    count: 3,
    includeExpectedAnswers: true,
  };

  it("returns questions renumbered from 1 and trimmed to count", async () => {
    const provider = scripted(
      JSON.stringify({
        questions: [
          { order: 9, content: "Q1", category: "warm-up", expectedAnswer: "A1" },
          { order: 4, content: "Q2", category: "deep" },
          { content: "Q3" },
          { content: "Q4 extra" },
        ],
      }),
    );
    const out = await generateQuestions(provider, base);
    expect(out.questions.map((q) => q.order)).toEqual([1, 2, 3]);
    expect(out.questions[0].expectedAnswer).toBe("A1");
    expect(out.questions).toHaveLength(3);
  });

  it("drops expected answers when not requested", async () => {
    const provider = scripted('{"questions":[{"content":"Q","expectedAnswer":"should be dropped"}]}');
    const out = await generateQuestions(provider, { ...base, includeExpectedAnswers: false });
    expect(out.questions[0].expectedAnswer).toBeUndefined();
    expect(provider.seen[0].system).toContain("Do not include expectedAnswer");
  });

  it("includes the participant profile in the prompt", async () => {
    const provider = scripted('{"questions":[{"content":"Q"}]}');
    await generateQuestions(provider, base);
    expect(provider.seen[0].user).toContain("Name: Sam");
  });
});
