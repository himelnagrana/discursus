export interface ParsedLine {
  speakerLabel: string;
  content: string;
  timestamp?: string;
}

const TS = String.raw`\d{1,2}:\d{2}(?::\d{2})?`;
// "[00:01] Name: text"  |  "00:01 Name: text"  |  "Name (00:01): text"  |  "**Name**: text"
const INLINE = new RegExp(
  String.raw`^\s*(?:\[(${TS})\]\s*|(${TS})\s+)?` +
    String.raw`(?:\*\*)?([^:*\[\]()]{1,60}?)(?:\*\*)?` +
    String.raw`(?:\s*[\[(](${TS})[\])])?` +
    String.raw`\s*:\s+(.+)$`,
);
// "Name [00:01]" or "**Name** (00:01)" on its own line, text follows on next lines
const HEADER = new RegExp(String.raw`^\s*(?:\*\*)?([^:*\[\]()]{1,60}?)(?:\*\*)?\s*[\[(](${TS})[\])]\s*$`);

/**
 * Parses plain-text transcripts exported by common tools into speaker-attributed lines.
 * Supported shapes:
 *   Speaker: text
 *   [00:01:02] Speaker: text
 *   Speaker (00:01:02): text
 *   Speaker [00:01:02]        <- header line, text on following lines
 *   continued text...
 * Anything before the first speaker is attributed to "Unknown".
 */
export function parseTextTranscript(text: string): ParsedLine[] {
  const lines: ParsedLine[] = [];
  const normalized = text.replace(/\r\n?/g, "\n");
  let pendingHeader: { speakerLabel: string; timestamp?: string } | null = null;

  for (const rawLine of normalized.split("\n")) {
    const line = rawLine.trimEnd();
    if (line.trim() === "") continue;

    const header = line.match(HEADER);
    if (header) {
      pendingHeader = { speakerLabel: header[1].trim(), timestamp: header[2] };
      continue;
    }

    const inline = line.match(INLINE);
    if (inline) {
      const timestamp = inline[1] ?? inline[2] ?? inline[4];
      const speakerLabel = inline[3].trim();
      const content = inline[5].trim();
      pendingHeader = null;
      lines.push({ speakerLabel, content, timestamp });
      continue;
    }

    // continuation of the previous message (or header-style speaker)
    if (pendingHeader) {
      // first body line under a header opens the message; later lines append to it below
      lines.push({ speakerLabel: pendingHeader.speakerLabel, content: line.trim(), timestamp: pendingHeader.timestamp });
      pendingHeader = null;
      continue;
    }

    const last = lines[lines.length - 1];
    if (last) {
      last.content = `${last.content}\n${line.trim()}`;
    } else {
      lines.push({ speakerLabel: "Unknown", content: line.trim() });
    }
  }

  return lines.filter((l) => l.content.trim().length > 0);
}

interface JsonLine {
  speaker?: string;
  speakerLabel?: string;
  name?: string;
  text?: string;
  content?: string;
  timestamp?: string;
}

/** Accepts an array of lines or an object with a `messages` / `transcript` array. */
export function parseJsonTranscript(raw: string): ParsedLine[] {
  const data: unknown = JSON.parse(raw);
  const items: unknown = Array.isArray(data)
    ? data
    : (data as { messages?: unknown; transcript?: unknown }).messages ?? (data as { transcript?: unknown }).transcript;

  if (!Array.isArray(items)) {
    throw new Error("JSON transcript must be an array or an object with a messages/transcript array");
  }

  return (items as JsonLine[])
    .map((item) => ({
      speakerLabel: (item.speakerLabel ?? item.speaker ?? item.name ?? "Unknown").toString().trim(),
      content: (item.content ?? item.text ?? "").toString().trim(),
      timestamp: item.timestamp,
    }))
    .filter((l) => l.content.length > 0);
}

const CUE_TIMING = /^\s*((?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3})\s*-->\s*\S+/;

/**
 * Parses WebVTT or SRT captions (Meet, Teams, Zoom and many players export these).
 * Speaker comes from a WebVTT voice tag (<v Alice>text) or a leading "Alice: text".
 * Cues without a speaker inherit the previous cue's speaker.
 */
export function parseCaptions(text: string): ParsedLine[] {
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  const lines: ParsedLine[] = [];
  let previousSpeaker = "Unknown";

  for (const block of blocks) {
    const rows = block.split("\n");
    const timingIndex = rows.findIndex((r) => CUE_TIMING.test(r));
    if (timingIndex === -1) continue; // WEBVTT header, NOTE blocks, SRT index lines

    const timing = rows[timingIndex].match(CUE_TIMING)!;
    // Drop milliseconds to match the rest of the app: 00:01:02.345 -> 00:01:02
    const timestamp = timing[1].replace(/[.,]\d{3}$/, "");

    const cueText = rows
      .slice(timingIndex + 1)
      .map((r) => r.trim())
      .filter(Boolean)
      .join("\n");
    if (!cueText) continue;

    let speaker = previousSpeaker;
    let content = cueText;

    const voice = cueText.match(/^<v(?:\.[\w.-]+)?\s+([^>]+)>/);
    if (voice) {
      speaker = voice[1].trim();
      content = cueText.replace(/^<v[^>]*>/, "");
    } else {
      const inline = content.match(/^([^:\n]{1,60}):\s+([\s\S]+)$/);
      if (inline) {
        speaker = inline[1].trim();
        content = inline[2];
      }
    }

    // Strip remaining caption markup such as <c>, </v>, <i>
    content = content.replace(/<\/?[^>]+>/g, "").trim();
    if (!content) continue;

    previousSpeaker = speaker;
    lines.push({ speakerLabel: speaker, content, timestamp });
  }

  return lines;
}

/** Captions are recognised by a WEBVTT header or by any "start --> end" timing line. */
export function looksLikeCaptions(text: string): boolean {
  return /^\uFEFF?WEBVTT/.test(text.trim()) || text.split("\n").some((r) => CUE_TIMING.test(r));
}

export function parseTranscript(
  text: string,
  format: "auto" | "text" | "json" | "captions" = "auto",
): ParsedLine[] {
  const trimmed = text.trim();
  const looksJson = trimmed.startsWith("[") || trimmed.startsWith("{");

  if (format === "captions") return parseCaptions(trimmed);
  if (format === "auto" && looksLikeCaptions(trimmed)) return parseCaptions(trimmed);

  if (format === "json" || (format === "auto" && looksJson)) {
    try {
      return parseJsonTranscript(trimmed);
    } catch (err) {
      if (format === "json") throw err;
      // auto mode: fall back to text parsing if it was not really JSON
    }
  }
  return parseTextTranscript(trimmed);
}
