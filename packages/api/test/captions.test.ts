import { describe, expect, it } from "vitest";
import { looksLikeCaptions, parseCaptions, parseTranscript } from "../src/transcript/parse.js";

const VTT = `WEBVTT

NOTE exported by a meeting tool

1
00:00:01.000 --> 00:00:04.500
<v Alice>Thanks for joining.</v>

00:00:05.000 --> 00:00:07.250
<v Bob>Happy to be here.
It is a long answer.</v>

00:00:08.000 --> 00:00:09.000
Bob continues without a tag
`;

const SRT = `1
00:00:01,000 --> 00:00:03,000
Alice: Let's start.

2
00:01:02,500 --> 00:01:04,000
Bob: <i>Sounds good.</i>

3
00:01:05,000 --> 00:01:06,000
Still Bob
`;

describe("parseCaptions", () => {
  it("reads WebVTT voice tags, timestamps and multi-line cues", () => {
    const lines = parseCaptions(VTT);
    expect(lines[0]).toEqual({ speakerLabel: "Alice", content: "Thanks for joining.", timestamp: "00:00:01" });
    expect(lines[1]).toMatchObject({ speakerLabel: "Bob", timestamp: "00:00:05" });
    expect(lines[1].content).toBe("Happy to be here.\nIt is a long answer.");
  });

  it("carries the previous speaker into cues without a tag", () => {
    const lines = parseCaptions(VTT);
    expect(lines[2]).toMatchObject({ speakerLabel: "Bob", content: "Bob continues without a tag" });
  });

  it("reads SRT cues with inline speaker labels and strips markup", () => {
    const lines = parseCaptions(SRT);
    expect(lines.map((l) => [l.speakerLabel, l.content])).toEqual([
      ["Alice", "Let's start."],
      ["Bob", "Sounds good."],
      ["Bob", "Still Bob"],
    ]);
    expect(lines[1].timestamp).toBe("00:01:02");
  });

  it("ignores the WEBVTT header and NOTE blocks", () => {
    expect(parseCaptions(VTT).some((l) => l.content.includes("NOTE"))).toBe(false);
  });

  it("drops cues that are empty after cleaning", () => {
    const lines = parseCaptions("00:00:01.000 --> 00:00:02.000\n<v Ana></v>\n\n00:00:03.000 --> 00:00:04.000\nReal text");
    expect(lines).toHaveLength(1);
    expect(lines[0].content).toBe("Real text");
  });
});

describe("caption detection", () => {
  it("detects WEBVTT headers and SRT timing lines", () => {
    expect(looksLikeCaptions(VTT)).toBe(true);
    expect(looksLikeCaptions(SRT)).toBe(true);
    expect(looksLikeCaptions("Alice: plain text")).toBe(false);
  });

  it("auto mode routes captions to the caption parser", () => {
    const lines = parseTranscript(VTT);
    expect(lines[0]).toMatchObject({ speakerLabel: "Alice", timestamp: "00:00:01" });
  });

  it("explicit captions format works even without a recognised header", () => {
    expect(parseTranscript(SRT, "captions")).toHaveLength(3);
  });
});
