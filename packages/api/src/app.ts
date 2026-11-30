import cors from "@fastify/cors";
import { createLLMProvider, type LLMProvider } from "@discursus/llm-adapters";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { registerAuth } from "./auth/plugin.js";
import { type AppConfig } from "./config.js";
import { HttpError } from "./errors.js";
import { authRoutes } from "./routes/auth.js";
import { analysisRoutes } from "./routes/analysis.js";
import { conversationRoutes } from "./routes/conversations.js";
import { llmRoutes } from "./routes/llm.js";
import { participantRoutes } from "./routes/participants.js";
import { questionRoutes } from "./routes/questions.js";

declare module "fastify" {
  interface FastifyInstance {
    llm: LLMProvider | null;
    discursusConfig: AppConfig;
    googleFetch: typeof fetch;
  }
}

export interface BuildAppOptions {
  config: AppConfig;
  /** Override the LLM provider (tests, or a custom adapter). Defaults to the env-configured one. */
  llm?: LLMProvider | null;
  /** Override the HTTP client used for Google token and userinfo calls (tests). */
  googleFetch?: typeof fetch;
  logger?: boolean;
}

export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = opts;
  const app = Fastify({ logger: opts.logger ?? config.NODE_ENV !== "test", bodyLimit: 5 * 1024 * 1024 });

  // An empty body sent with content-type application/json is treated as "no body" instead of a 400.
  // Malformed JSON still fails with 400.
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    if (!body || (body as string).trim() === "") return done(null, undefined);
    try {
      done(null, JSON.parse(body as string));
    } catch {
      const err = new Error("Malformed JSON body") as Error & { statusCode: number };
      err.statusCode = 400;
      done(err, undefined);
    }
  });

  app.decorate("discursusConfig", config);
  app.decorate("llm", opts.llm !== undefined ? opts.llm : createLLMProvider(config));
  app.decorate("googleFetch", opts.googleFetch ?? fetch);

  await app.register(cors, {
    origin: config.WEB_ORIGIN.split(",").map((o) => o.trim()),
    credentials: true,
  });

  await registerAuth(app, config);

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: "validation_error",
        message: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
      });
    }
    // Fastify's own validation / parse errors carry a statusCode
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.code(status).send({ error: "bad_request", message: err.message });
    }
    app.log.error(err);
    return reply.code(500).send({ error: "internal_error", message: "Something went wrong" });
  });

  await app.register(
    async (api) => {
      api.get("/health", async () => ({ ok: true }));
      await api.register(authRoutes, { prefix: "/auth" });
      await api.register(participantRoutes, { prefix: "/participants" });
      await api.register(conversationRoutes, { prefix: "/conversations" });
      await api.register(analysisRoutes, { prefix: "/conversations" });
      await api.register(questionRoutes, { prefix: "/questions" });
      await api.register(llmRoutes, { prefix: "/llm" });
    },
    { prefix: "/api" },
  );

  return app;
}
