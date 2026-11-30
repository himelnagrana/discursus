import { describe, expect, it } from "vitest";
import { parseJsonTranscript, parseTextTranscript, parseTranscript } from "../src/transcript/parse.js";

describe("parseTextTranscript", () => {
  it("parses simple Speaker: text lines", () => {
    const lines = parseTextTranscript("Alice: Hello there\nBob: Hi Alice");
    expect(lines).toEqual([
      { speakerLabel: "Alice", content: "Hello there", timestamp: undefined },
      { speakerLabel: "Bob", content: "Hi Alice", timestamp: undefined },
    ]);
  });

  it("extracts leading and parenthesised timestamps", () => {
    const lines = parseTextTranscript("[00:01:02] Alice: First\nBob (00:01:10): Second");
    expect(lines[0]).toMatchObject({ speakerLabel: "Alice", content: "First", timestamp: "00:01:02" });
    expect(lines[1]).toMatchObject({ speakerLabel: "Bob", content: "Second", timestamp: "00:01:10" });
  });

  it("handles header-style speaker lines with continuation text", () => {
    const text = "**Alice** (00:00:05)\nThis is a long answer\nthat spans two lines.\n\nBob [00:00:20]\nShort reply.";
    const lines = parseTextTranscript(text);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ speakerLabel: "Alice", timestamp: "00:00:05" });
    expect(lines[0].content).toBe("This is a long answer\nthat spans two lines.");
    expect(lines[1]).toMatchObject({ speakerLabel: "Bob", content: "Short reply.", timestamp: "00:00:20" });
  });

  it("appends stray continuation lines to the previous message", () => {
    const lines = parseTextTranscript("Alice: first part\nsecond part");
    expect(lines).toHaveLength(1);
    expect(lines[0].content).toBe("first part\nsecond part");
  });

  it("attributes text before any speaker to Unknown", () => {
    const lines = parseTextTranscript("just some preamble\nAlice: hi");
    expect(lines[0]).toMatchObject({ speakerLabel: "Unknown", content: "just some preamble" });
    expect(lines[1].speakerLabel).toBe("Alice");
  });

  it("does not treat URLs as speakers", () => {
    const lines = parseTextTranscript("Alice: see https://example.com/x");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ speakerLabel: "Alice", content: "see https://example.com/x" });
  });

  it("normalises CRLF and skips blank lines", () => {
    const lines = parseTextTranscript("Alice: one\r\n\r\nBob: two\r\n");
    expect(lines.map((l) => l.content)).toEqual(["one", "two"]);
  });
});

describe("parseJsonTranscript", () => {
  it("accepts an array of speaker/text objects", () => {
    const lines = parseJsonTranscript(
      JSON.stringify([
        { speaker: "Alice", text: "Hi", timestamp: "00:00:01" },
        { name: "Bob", content: "Hello" },
      ]),
    );
    expect(lines).toEqual([
      { speakerLabel: "Alice", content: "Hi", timestamp: "00:00:01" },
      { speakerLabel: "Bob", content: "Hello", timestamp: undefined },
    ]);
  });

  it("accepts an object wrapping a messages array", () => {
    const lines = parseJsonTranscript(JSON.stringify({ messages: [{ speakerLabel: "A", text: "x" }] }));
    expect(lines).toHaveLength(1);
  });

  it("rejects objects without a message array", () => {
    expect(() => parseJsonTranscript(JSON.stringify({ foo: 1 }))).toThrow();
  });
});

describe("parseTranscript (auto detect)", () => {
  it("detects JSON from the leading bracket", () => {
    const lines = parseTranscript('[{"speaker":"A","text":"hi"}]');
    expect(lines[0]).toMatchObject({ speakerLabel: "A", content: "hi" });
  });

  it("falls back to text parsing when JSON-looking input is not valid JSON", () => {
    const lines = parseTranscript("[00:01] Alice: hi");
    expect(lines[0]).toMatchObject({ speakerLabel: "Alice", content: "hi", timestamp: "00:01" });
  });

  it("throws in explicit json mode on invalid input", () => {
    expect(() => parseTranscript("not json", "json")).toThrow();
  });
});
