import { ParticipantInput } from "@discursus/shared";
import type { FastifyPluginAsync } from "fastify";
import { Types } from "mongoose";
import { badRequest, notFound } from "../errors.js";
import { ParticipantModel } from "../models/index.js";
import { toParticipant } from "../mappers.js";

const requireId = (id: string, what: string) => {
  if (!Types.ObjectId.isValid(id)) throw notFound(what);
  return id;
};

export const participantRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", app.authenticate);

  app.get("/", async (request) => {
    const docs = await ParticipantModel.find({ userId: request.user.sub }).sort({ createdAt: -1 }).lean();
    return docs.map(toParticipant);
  });

  app.post("/", async (request, reply) => {
    const input = ParticipantInput.parse(request.body);
    const doc = await ParticipantModel.create({ ...input, userId: request.user.sub });
    return reply.code(201).send(toParticipant(doc.toObject()));
  });

  app.get<{ Params: { id: string } }>("/:id", async (request) => {
    const id = requireId(request.params.id, "Participant");
    const doc = await ParticipantModel.findOne({ _id: id, userId: request.user.sub }).lean();
    if (!doc) throw notFound("Participant");
    return toParticipant(doc);
  });

  app.put<{ Params: { id: string } }>("/:id", async (request) => {
    const id = requireId(request.params.id, "Participant");
    const input = ParticipantInput.partial().parse(request.body);
    if (Object.keys(input).length === 0) throw badRequest("Nothing to update");
    const doc = await ParticipantModel.findOneAndUpdate(
      { _id: id, userId: request.user.sub },
      { $set: input },
      { returnDocument: "after" },
    ).lean();
    if (!doc) throw notFound("Participant");
    return toParticipant(doc);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const id = requireId(request.params.id, "Participant");
    const res = await ParticipantModel.deleteOne({ _id: id, userId: request.user.sub });
    if (res.deletedCount === 0) throw notFound("Participant");
    return reply.code(204).send();
  });
};
