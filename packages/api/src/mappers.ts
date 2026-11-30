import type { Analysis, Conversation, Message, Participant, QuestionTemplate } from "@discursus/shared";

/** Lean docs carry _id and Date fields. These helpers turn them into the public DTOs. */
type Lean = { _id: { toString(): string }; createdAt?: Date; updatedAt?: Date } & Record<string, unknown>;

const iso = (d?: Date) => (d ? new Date(d).toISOString() : new Date(0).toISOString());
const str = (v: unknown) => (v == null ? undefined : String(v));

export function toParticipant(doc: Lean): Participant {
  return {
    id: doc._id.toString(),
    name: doc.name as string,
    email: str(doc.email),
    role: doc.role as string,
    bio: str(doc.bio),
    linkedinUrl: str(doc.linkedinUrl),
    notes: str(doc.notes),
    createdAt: iso(doc.createdAt),
  };
}

export function toConversation(doc: Lean): Conversation {
  return {
    id: doc._id.toString(),
    title: doc.title as string,
    purpose: (doc.purpose as string) ?? "",
    type: doc.type as Conversation["type"],
    status: doc.status as Conversation["status"],
    source: doc.source as Conversation["source"],
    sourceTool: str(doc.sourceTool),
    participantIds: ((doc.participantIds as unknown[]) ?? []).map((id) => String(id)),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

export function toMessage(doc: Lean): Message {
  return {
    id: doc._id.toString(),
    conversationId: String(doc.conversationId),
    participantId: str(doc.participantId),
    speakerLabel: doc.speakerLabel as string,
    role: doc.role as Message["role"],
    content: doc.content as string,
    order: doc.order as number,
    timestamp: str(doc.timestamp),
  };
}

export function toAnalysis(doc: Lean): Analysis {
  return {
    id: doc._id.toString(),
    conversationId: String(doc.conversationId),
    type: doc.type as Analysis["type"],
    model: doc.model as string,
    provider: doc.provider as string,
    result: doc.result as Analysis["result"],
    createdAt: iso(doc.createdAt),
  };
}

export function toQuestionTemplate(doc: Lean): QuestionTemplate {
  return {
    id: doc._id.toString(),
    title: doc.title as string,
    purpose: doc.purpose as string,
    targetRole: doc.targetRole as string,
    questions: ((doc.questions as QuestionTemplate["questions"]) ?? []).map((q) => ({
      order: q.order,
      content: q.content,
      category: q.category ?? undefined,
      expectedAnswer: q.expectedAnswer ?? undefined,
    })),
    provider: doc.provider as string,
    model: doc.model as string,
    createdAt: iso(doc.createdAt),
  };
}
