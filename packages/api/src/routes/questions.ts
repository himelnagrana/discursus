import { generateQuestions, LLMError } from "@discursus/llm-adapters";
import { GenerateQuestionsInput } from "@discursus/shared";
import type { FastifyPluginAsync } from "fastify";
import { Types } from "mongoose";
import { notFound, unavailable } from "../errors.js";
import { toQuestionTemplate } from "../mappers.js";
import { ParticipantModel, QuestionTemplateModel } from "../models/index.js";

export const questionRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", app.authenticate);

  const profileText = (p: { name: string; role: string; bio?: string | null; notes?: string | null; linkedinUrl?: string | null }) =>
    [
      `Name: ${p.name}`,
      `Role: ${p.role}`,
      p.bio ? `Bio: ${p.bio}` : null,
      p.linkedinUrl ? `LinkedIn: ${p.linkedinUrl}` : null,
      p.notes ? `Notes: ${p.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");

  /** Generates an ordered question set from purpose + target role (+ optional participant profile). */
  app.post("/generate", async (request, reply) => {
    const provider = app.llm;
    if (!provider) throw unavailable("No LLM configured. Set LLM_PROVIDER in .env (see .env.example).");

    const input = GenerateQuestionsInput.parse(request.body);

    let participantProfile = input.participantProfile;
    if (input.participantId) {
      if (!Types.ObjectId.isValid(input.participantId)) throw notFound("Participant");
      const p = await ParticipantModel.findOne({ _id: input.participantId, userId: request.user.sub }).lean();
      if (!p) throw notFound("Participant");
      participantProfile = [participantProfile, profileText(p)].filter(Boolean).join("\n\n");
    }

    try {
      const { questions, model, provider: providerName } = await generateQuestions(provider, {
        purpose: input.purpose,
        targetRole: input.targetRole,
        participantProfile,
        count: input.count,
        includeExpectedAnswers: input.includeExpectedAnswers,
      });

      const doc = await QuestionTemplateModel.create({
        userId: request.user.sub,
        title: `${input.targetRole}: ${input.purpose.slice(0, 80)}`,
        purpose: input.purpose,
        targetRole: input.targetRole,
        participantId: input.participantId,
        questions,
        provider: providerName,
        model,
      });
      return reply.code(201).send(toQuestionTemplate(doc.toObject()));
    } catch (err) {
      if (err instanceof LLMError) {
        request.log.warn({ err }, "LLM provider error");
        return reply.code(502).send({ error: "llm_error", message: err.message });
      }
      throw err;
    }
  });

  app.get("/templates", async (request) => {
    const docs = await QuestionTemplateModel.find({ userId: request.user.sub }).sort({ createdAt: -1 }).lean();
    return docs.map(toQuestionTemplate);
  });

  app.get<{ Params: { id: string } }>("/templates/:id", async (request) => {
    if (!Types.ObjectId.isValid(request.params.id)) throw notFound("Question set");
    const doc = await QuestionTemplateModel.findOne({ _id: request.params.id, userId: request.user.sub }).lean();
    if (!doc) throw notFound("Question set");
    return toQuestionTemplate(doc);
  });

  app.delete<{ Params: { id: string } }>("/templates/:id", async (request, reply) => {
    if (!Types.ObjectId.isValid(request.params.id)) throw notFound("Question set");
    const res = await QuestionTemplateModel.deleteOne({ _id: request.params.id, userId: request.user.sub });
    if (res.deletedCount === 0) throw notFound("Question set");
    return reply.code(204).send();
  });
};
