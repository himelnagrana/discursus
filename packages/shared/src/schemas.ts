import { z } from "zod";

// ---------- Enums ----------

export const ConversationType = z.enum(["interview", "meeting", "casual", "other"]);
export type ConversationType = z.infer<typeof ConversationType>;

export const ConversationStatus = z.enum(["draft", "active", "completed"]);
export type ConversationStatus = z.infer<typeof ConversationStatus>;

export const ConversationSource = z.enum(["manual", "import", "live-capture"]);
export type ConversationSource = z.infer<typeof ConversationSource>;

export const MessageRole = z.enum(["questioner", "responder", "other"]);
export type MessageRole = z.infer<typeof MessageRole>;

export const AnalysisType = z.enum(["summary", "sentiment", "insights", "scoring"]);
export type AnalysisType = z.infer<typeof AnalysisType>;

// ---------- Auth ----------

export const RegisterInput = z.object({
  email: z.email(),
  name: z.string().min(1).max(120),
  password: z.string().min(8).max(200),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email: z.email(),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const AuthUser = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  avatar: z.string().optional(),
});
export type AuthUser = z.infer<typeof AuthUser>;

export const AuthResponse = z.object({
  token: z.string(),
  user: AuthUser,
});
export type AuthResponse = z.infer<typeof AuthResponse>;

// ---------- Participants ----------

export const ParticipantInput = z.object({
  name: z.string().min(1).max(120),
  email: z.email().optional(),
  role: z.string().min(1).max(120),
  bio: z.string().max(5000).optional(),
  linkedinUrl: z.url().optional(),
  notes: z.string().max(5000).optional(),
});
export type ParticipantInput = z.infer<typeof ParticipantInput>;

export const Participant = ParticipantInput.extend({
  id: z.string(),
  createdAt: z.string(),
});
export type Participant = z.infer<typeof Participant>;

// ---------- Conversations ----------

export const ConversationInput = z.object({
  title: z.string().min(1).max(200),
  purpose: z.string().max(2000).default(""),
  type: ConversationType.default("interview"),
  status: ConversationStatus.default("draft"),
  source: ConversationSource.default("manual"),
  participantIds: z.array(z.string()).max(50).default([]),
});
export type ConversationInput = z.input<typeof ConversationInput>;

// Explicit update schema. Not `.partial()` of the create schema, because defaults would
// otherwise overwrite stored values on every PUT.
export const ConversationUpdate = z
  .object({
    title: z.string().min(1).max(200).optional(),
    purpose: z.string().max(2000).optional(),
    type: ConversationType.optional(),
    status: ConversationStatus.optional(),
    source: ConversationSource.optional(),
    participantIds: z.array(z.string()).max(50).optional(),
  })
  .strict();
export type ConversationUpdate = z.infer<typeof ConversationUpdate>;

export const Conversation = ConversationInput.extend({
  id: z.string(),
  sourceTool: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Conversation = z.infer<typeof Conversation>;

// ---------- Messages (Q&A lines / transcript lines) ----------

export const MessageInput = z.object({
  speakerLabel: z.string().min(1).max(120),
  participantId: z.string().optional(),
  role: MessageRole.default("other"),
  content: z.string().min(1).max(20000),
  timestamp: z.string().optional(),
});
export type MessageInput = z.input<typeof MessageInput>;

export const MessageUpdate = z
  .object({
    speakerLabel: z.string().min(1).max(120).optional(),
    participantId: z.string().optional(),
    role: MessageRole.optional(),
    content: z.string().min(1).max(20000).optional(),
    timestamp: z.string().optional(),
  })
  .strict();
export type MessageUpdate = z.infer<typeof MessageUpdate>;

export const Message = MessageInput.extend({
  id: z.string(),
  conversationId: z.string(),
  order: z.number().int().nonnegative(),
});
export type Message = z.infer<typeof Message>;

// ---------- Transcript import ----------

export const ImportTranscriptInput = z.object({
  title: z.string().min(1).max(200),
  purpose: z.string().max(2000).default(""),
  type: ConversationType.default("meeting"),
  sourceTool: z.string().max(100).optional(),
  format: z.enum(["auto", "text", "json", "captions"]).default("auto"),
  text: z.string().min(1).max(2_000_000),
});
export type ImportTranscriptInput = z.input<typeof ImportTranscriptInput>;

// ---------- Analysis ----------

export const AnalysisResult = z.object({
  summary: z.string().optional(),
  sentiment: z
    .object({
      overall: z.enum(["positive", "neutral", "negative", "mixed"]),
      notes: z.string().optional(),
    })
    .optional(),
  insights: z.array(z.string()).optional(),
  scores: z.record(z.string(), z.number()).optional(),
});
export type AnalysisResult = z.infer<typeof AnalysisResult>;

export const Analysis = z.object({
  id: z.string(),
  conversationId: z.string(),
  type: AnalysisType,
  model: z.string(),
  provider: z.string(),
  result: AnalysisResult,
  createdAt: z.string(),
});
export type Analysis = z.infer<typeof Analysis>;

export const AnalyzeInput = z.object({
  types: z.array(AnalysisType).min(1).default(["summary", "sentiment", "insights"]),
});
export type AnalyzeInput = z.input<typeof AnalyzeInput>;

// ---------- Question generation ----------

export const GeneratedQuestion = z.object({
  order: z.number().int().positive(),
  content: z.string().min(1),
  category: z.string().optional(),
  expectedAnswer: z.string().optional(),
});
export type GeneratedQuestion = z.infer<typeof GeneratedQuestion>;

export const GenerateQuestionsInput = z.object({
  purpose: z.string().min(1).max(2000),
  targetRole: z.string().min(1).max(200),
  participantProfile: z.string().max(10000).default(""),
  count: z.number().int().min(1).max(50).default(10),
  includeExpectedAnswers: z.boolean().default(true),
  participantId: z.string().optional(),
});
export type GenerateQuestionsInput = z.input<typeof GenerateQuestionsInput>;

export const QuestionTemplate = z.object({
  id: z.string(),
  title: z.string(),
  purpose: z.string(),
  targetRole: z.string(),
  questions: z.array(GeneratedQuestion),
  provider: z.string(),
  model: z.string(),
  createdAt: z.string(),
});
export type QuestionTemplate = z.infer<typeof QuestionTemplate>;

// ---------- Errors ----------

export const ApiError = z.object({
  error: z.string(),
  message: z.string(),
});
export type ApiError = z.infer<typeof ApiError>;
