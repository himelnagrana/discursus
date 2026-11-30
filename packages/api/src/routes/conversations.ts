import {
  ConversationInput,
  ConversationUpdate,
  ImportTranscriptInput,
  MessageInput,
  MessageUpdate,
} from "@discursus/shared";
import type { FastifyPluginAsync } from "fastify";
import { Types } from "mongoose";
import { z } from "zod";
import { badRequest, notFound } from "../errors.js";
import { toConversation, toMessage } from "../mappers.js";
import { AnalysisModel, ConversationModel, MessageModel } from "../models/index.js";
import { parseTranscript } from "../transcript/parse.js";

const objectId = (id: string, what: string) => {
  if (!Types.ObjectId.isValid(id)) throw notFound(what);
  return new Types.ObjectId(id);
};

export const conversationRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", app.authenticate);

  // ---------- conversations ----------

  app.get("/", async (request) => {
    const docs = await ConversationModel.find({ userId: request.user.sub }).sort({ updatedAt: -1 }).lean();
    return docs.map(toConversation);
  });

  app.post("/", async (request, reply) => {
    const input = ConversationInput.parse(request.body);
    const doc = await ConversationModel.create({
      ...input,
      userId: request.user.sub,
      participantIds: input.participantIds.map((id) => objectId(id, "Participant")),
    });
    return reply.code(201).send(toConversation(doc.toObject()));
  });

  /**
   * Imports a transcript from another tool (Gemini notes, Otter, Meet captions, a JSON export...).
   * Creates the conversation and its ordered message lines in one go.
   */
  app.post("/import", async (request, reply) => {
    const input = ImportTranscriptInput.parse(request.body);
    const lines = parseTranscript(input.text, input.format);
    if (lines.length === 0) throw badRequest("No transcript lines could be parsed from the input");

    const conversation = await ConversationModel.create({
      userId: request.user.sub,
      title: input.title,
      purpose: input.purpose,
      type: input.type,
      status: "completed",
      source: "import",
      sourceTool: input.sourceTool,
      participantIds: [],
    });

    await MessageModel.insertMany(
      lines.map((line, i) => ({
        userId: request.user.sub,
        conversationId: conversation._id,
        speakerLabel: line.speakerLabel.slice(0, 120),
        role: "other",
        content: line.content,
        timestamp: line.timestamp,
        order: i + 1,
      })),
    );

    return reply.code(201).send({
      conversation: toConversation(conversation.toObject()),
      messageCount: lines.length,
      speakers: [...new Set(lines.map((l) => l.speakerLabel))],
    });
  });

  app.get<{ Params: { id: string } }>("/:id", async (request) => {
    const id = objectId(request.params.id, "Conversation");
    const doc = await ConversationModel.findOne({ _id: id, userId: request.user.sub }).lean();
    if (!doc) throw notFound("Conversation");
    return toConversation(doc);
  });

  app.put<{ Params: { id: string } }>("/:id", async (request) => {
    const id = objectId(request.params.id, "Conversation");
    const input = ConversationUpdate.parse(request.body);
    if (Object.keys(input).length === 0) throw badRequest("Nothing to update");

    const update: Record<string, unknown> = { ...input };
    if (input.participantIds) {
      update.participantIds = input.participantIds.map((pid) => objectId(pid, "Participant"));
    }

    const doc = await ConversationModel.findOneAndUpdate(
      { _id: id, userId: request.user.sub },
      { $set: update },
      { returnDocument: "after" },
    ).lean();
    if (!doc) throw notFound("Conversation");
    return toConversation(doc);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const id = objectId(request.params.id, "Conversation");
    const owned = { conversationId: id, userId: request.user.sub };
    const res = await ConversationModel.deleteOne({ _id: id, userId: request.user.sub });
    if (res.deletedCount === 0) throw notFound("Conversation");
    await Promise.all([MessageModel.deleteMany(owned), AnalysisModel.deleteMany(owned)]);
    return reply.code(204).send();
  });

  // ---------- messages ----------

  const assertOwned = async (conversationId: Types.ObjectId, userId: string) => {
    const exists = await ConversationModel.exists({ _id: conversationId, userId });
    if (!exists) throw notFound("Conversation");
  };

  app.get<{ Params: { id: string } }>("/:id/messages", async (request) => {
    const id = objectId(request.params.id, "Conversation");
    await assertOwned(id, request.user.sub);
    const docs = await MessageModel.find({ conversationId: id, userId: request.user.sub })
      .sort({ order: 1 })
      .lean();
    return docs.map(toMessage);
  });

  /** Accepts one message or an array (the wizard posts the whole Q&A set in one call). */
  app.post<{ Params: { id: string } }>("/:id/messages", async (request, reply) => {
    const id = objectId(request.params.id, "Conversation");
    await assertOwned(id, request.user.sub);

    const body = z.union([MessageInput, z.array(MessageInput).min(1).max(500)]).parse(request.body);
    const items = Array.isArray(body) ? body : [body];

    const last = await MessageModel.findOne({ conversationId: id }).sort({ order: -1 }).select("order").lean();
    const start = (last?.order ?? 0) + 1;

    const docs = await MessageModel.insertMany(
      items.map((m, i) => ({
        ...m,
        userId: request.user.sub,
        conversationId: id,
        participantId: m.participantId ? objectId(m.participantId, "Participant") : undefined,
        order: start + i,
      })),
    );
    return reply.code(201).send(docs.map((d) => toMessage(d.toObject())));
  });

  app.put<{ Params: { id: string; mid: string } }>("/:id/messages/:mid", async (request) => {
    const id = objectId(request.params.id, "Conversation");
    const mid = objectId(request.params.mid, "Message");
    const input = MessageUpdate.parse(request.body);
    if (Object.keys(input).length === 0) throw badRequest("Nothing to update");
    const update: Record<string, unknown> = { ...input };
    if (input.participantId) update.participantId = objectId(input.participantId, "Participant");

    const doc = await MessageModel.findOneAndUpdate(
      { _id: mid, conversationId: id, userId: request.user.sub },
      { $set: update },
      { returnDocument: "after" },
    ).lean();
    if (!doc) throw notFound("Message");
    return toMessage(doc);
  });

  app.delete<{ Params: { id: string; mid: string } }>("/:id/messages/:mid", async (request, reply) => {
    const id = objectId(request.params.id, "Conversation");
    const mid = objectId(request.params.mid, "Message");
    const res = await MessageModel.deleteOne({ _id: mid, conversationId: id, userId: request.user.sub });
    if (res.deletedCount === 0) throw notFound("Message");
    return reply.code(204).send();
  });
};
