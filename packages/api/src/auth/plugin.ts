import fastifyJwt from "@fastify/jwt";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppConfig } from "../config.js";

export interface TokenPayload {
  sub: string;
  email: string;
  purpose?: "session" | "oauth-state";
  nonce?: string;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: TokenPayload;
    user: TokenPayload;
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function registerAuth(app: FastifyInstance, cfg: AppConfig): Promise<void> {
  await app.register(fastifyJwt, {
    secret: cfg.JWT_SECRET,
    sign: { expiresIn: cfg.JWT_EXPIRES_IN },
  });

  app.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
      if (request.user.purpose && request.user.purpose !== "session") {
        throw new Error("wrong token purpose");
      }
    } catch {
      return reply.code(401).send({ error: "unauthorized", message: "Missing or invalid token" });
    }
  });
}
