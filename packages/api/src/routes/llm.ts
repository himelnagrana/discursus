import type { FastifyPluginAsync } from "fastify";

export const llmRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", app.authenticate);

  /** Lets the UI show which backend is active. Never returns keys or URLs. */
  app.get("/status", async () => {
    const provider = app.llm;
    return {
      configured: provider !== null,
      provider: provider?.name ?? "none",
      model: provider?.model ?? null,
    };
  });
};
