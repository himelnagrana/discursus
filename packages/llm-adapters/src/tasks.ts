import { AnalysisResult, AnalysisType, GeneratedQuestion } from "@discursus/shared";
import { z } from "zod";
import { extractJson } from "./json.js";
import { LLMError, type LLMProvider } from "./types.js";

function parseModelJson(text: string, providerName: string): unknown {
  try {
    return extractJson(text);
  } catch (err) {
    throw new LLMError(`LLM returned invalid JSON: ${(err as Error).message}`, providerName);
  }
}

export interface QuestionPromptInput {
  purpose: string;
  targetRole: string;
  participantProfile?: string;
  count: number;
  includeExpectedAnswers: boolean;
}

export interface TranscriptLine {
  order: number;
  speaker: string;
  role: string;
  content: string;
}

export interface AnalyzeOptions {
  title: string;
  purpose: string;
  types: AnalysisType[];
}

const ANALYSIS_INSTRUCTIONS: Record<AnalysisType, string> = {
  summary: `"summary": a 3-5 sentence summary of what was discussed and concluded.`,
  sentiment: `"sentiment": { "overall": "positive" | "neutral" | "negative" | "mixed", "notes": short explanation }.`,
  insights: `"insights": array of 3-7 short strings, the most useful takeaways for the stated purpose.`,
  scoring: `"scores": object mapping criterion names to numbers from 1 to 10, judged against the stated purpose.`,
};

export function buildTranscriptBlock(lines: TranscriptLine[]): string {
  return lines
    .map((l) => `[${l.order}] ${l.speaker}${l.role !== "other" ? ` (${l.role})` : ""}: ${l.content}`)
    .join("\n");
}

export function buildAnalysisPrompt(lines: TranscriptLine[], opts: AnalyzeOptions) {
  const fields = opts.types.map((t) => `- ${ANALYSIS_INSTRUCTIONS[t]}`).join("\n");

  const system = [
    "You analyze conversations and transcripts.",
    "Be factual. Only state what the transcript supports. Do not invent facts about speakers.",
    "Return ONLY a JSON object with the requested keys and no other text.",
    "Requested keys:",
    fields,
  ].join("\n");

  const user = [
    `Conversation title: ${opts.title}`,
    `Purpose: ${opts.purpose || "not stated"}`,
    "",
    "Transcript:",
    buildTranscriptBlock(lines),
  ].join("\n");

  return { system, user };
}

/** Runs the requested analyses in one LLM call and validates the result. */
export async function analyzeConversation(
  provider: LLMProvider,
  lines: TranscriptLine[],
  opts: AnalyzeOptions,
): Promise<{ result: AnalysisResult; model: string; provider: string; raw: string }> {
  const { system, user } = buildAnalysisPrompt(lines, opts);
  const response = await provider.complete({ system, user, json: true, temperature: 0.1, maxTokens: 2048 });

  const parsed = AnalysisResult.safeParse(parseModelJson(response.text, provider.name));
  if (!parsed.success) {
    throw new LLMError(`LLM analysis did not match expected shape: ${parsed.error.message}`, provider.name);
  }

  return {
    result: parsed.data,
    model: response.model,
    provider: response.provider,
    raw: response.text,
  };
}

// Models are not trusted to number questions correctly, so `order` is optional here and reassigned below.
const ModelQuestion = GeneratedQuestion.partial({ order: true }).extend({
  content: z.string().min(1),
});

const QuestionsEnvelope = z.object({
  questions: z.array(ModelQuestion).min(1),
});

export function buildQuestionPrompt(input: QuestionPromptInput) {
  const expected = input.includeExpectedAnswers
    ? `Each question must include "expectedAnswer": a short description of a good answer.`
    : `Do not include expectedAnswer.`;

  const system = [
    "You design structured conversation and interview question sets.",
    "Order questions from warm-up to deep or difficult. Group related questions with a short category label.",
    expected,
    `Return ONLY a JSON object of the form {"questions":[{"order":1,"content":"...","category":"...","expectedAnswer":"..."}]} with exactly ${input.count} questions.`,
  ].join("\n");

  const user = [
    `Purpose of the conversation: ${input.purpose}`,
    `Role of the person being asked: ${input.targetRole}`,
    input.participantProfile ? `Participant profile:\n${input.participantProfile}` : "No participant profile provided.",
  ].join("\n");

  return { system, user };
}

export async function generateQuestions(
  provider: LLMProvider,
  input: QuestionPromptInput,
): Promise<{ questions: GeneratedQuestion[]; model: string; provider: string }> {
  const { system, user } = buildQuestionPrompt(input);
  const response = await provider.complete({ system, user, json: true, temperature: 0.7, maxTokens: 3072 });

  const parsed = QuestionsEnvelope.safeParse(parseModelJson(response.text, provider.name));
  if (!parsed.success) {
    throw new LLMError(`LLM questions did not match expected shape: ${parsed.error.message}`, provider.name);
  }

  const questions: GeneratedQuestion[] = parsed.data.questions.slice(0, input.count).map((q, i) => ({
    order: i + 1,
    content: q.content,
    category: q.category,
    expectedAnswer: input.includeExpectedAnswers ? q.expectedAnswer : undefined,
  }));

  return { questions, model: response.model, provider: response.provider };
}
