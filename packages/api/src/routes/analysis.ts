import { analyzeConversation, LLMError } from "@discursus/llm-adapters";
import { AnalyzeInput } from "@discursus/shared";
import type { FastifyPluginAsync } from "fastify";
import { Types } from "mongoose";
import { badRequest, notFound, unavailable } from "../errors.js";
import { toAnalysis } from "../mappers.js";
import { AnalysisModel, ConversationModel, MessageModel } from "../models/index.js";

export const analysisRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", app.authenticate);

  const ownedConversation = async (id: string, userId: string) => {
    if (!Types.ObjectId.isValid(id)) throw notFound("Conversation");
    const conv = await ConversationModel.findOne({ _id: id, userId }).lean();
    if (!conv) throw notFound("Conversation");
    return conv;
  };

  app.get<{ Params: { id: string } }>("/:id/analyses", async (request) => {
    await ownedConversation(request.params.id, request.user.sub);
    const docs = await AnalysisModel.find({
      conversationId: request.params.id,
      userId: request.user.sub,
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(toAnalysis);
  });

  app.post<{ Params: { id: string } }>("/:id/analyze", async (request, reply) => {
    const provider = app.llm;
    if (!provider) {
      throw unavailable("No LLM configured. Set LLM_PROVIDER in .env (see .env.example).");
    }

    const input = AnalyzeInput.parse(request.body ?? {});
    const conv = await ownedConversation(request.params.id, request.user.sub);

    const messages = await MessageModel.find({ conversationId: conv._id, userId: request.user.sub })
      .sort({ order: 1 })
      .lean();
    if (messages.length === 0) throw badRequest("Conversation has no messages to analyze");

    const lines = messages.map((m) => ({
      order: m.order,
      speaker: m.speakerLabel,
      role: m.role,
      content: m.content,
    }));

    try {
      const { result, model, provider: providerName } = await analyzeConversation(provider, lines, {
        title: conv.title,
        purpose: conv.purpose ?? "",
        types: input.types,
      });

      // One document per analysis type so each can be re-run and listed independently.
      const docs = await Promise.all(
        input.types.map((type) => {
          const slice = pick(result, type);
          return AnalysisModel.create({
            userId: request.user.sub,
            conversationId: conv._id,
            type,
            model,
            provider: providerName,
            result: slice,
          });
        }),
      );
      return reply.code(201).send(docs.map((d) => toAnalysis(d.toObject())));
    } catch (err) {
      if (err instanceof LLMError) {
        request.log.warn({ err }, "LLM provider error");
        return reply.code(502).send({ error: "llm_error", message: err.message });
      }
      throw err;
    }
  });
};

function pick(result: Record<string, unknown>, type: string): Record<string, unknown> {
  switch (type) {
    case "summary":
      return { summary: result.summary };
    case "sentiment":
      return { sentiment: result.sentiment };
    case "insights":
      return { insights: result.insights };
    case "scoring":
      return { scores: result.scores };
    default:
      return {};
  }
}
