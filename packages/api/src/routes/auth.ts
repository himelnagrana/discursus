import { AuthResponse, LoginInput, RegisterInput, type AuthUser } from "@discursus/shared";
import type { FastifyPluginAsync } from "fastify";
import { randomBytes } from "node:crypto";
import { buildGoogleAuthUrl, exchangeGoogleCode } from "../auth/google.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { googleEnabled } from "../config.js";
import { conflict, notFound } from "../errors.js";
import { UserModel } from "../models/index.js";

const toAuthUser = (u: { _id: { toString(): string }; email: string; name: string; avatar?: string | null }): AuthUser => ({
  id: u._id.toString(),
  email: u.email,
  name: u.name,
  avatar: u.avatar ?? undefined,
});

export const authRoutes: FastifyPluginAsync = async (app) => {
  const cfg = app.discursusConfig;

  const issue = (user: { _id: { toString(): string }; email: string; name: string; avatar?: string | null }) => {
    const token = app.jwt.sign({ sub: user._id.toString(), email: user.email, purpose: "session" });
    return AuthResponse.parse({ token, user: toAuthUser(user) });
  };

  app.post("/register", async (request, reply) => {
    const input = RegisterInput.parse(request.body);
    const existing = await UserModel.findOne({ email: input.email.toLowerCase() }).lean();
    if (existing) throw conflict("An account with this email already exists");

    const user = await UserModel.create({
      email: input.email,
      name: input.name,
      passwordHash: await hashPassword(input.password),
    });
    return reply.code(201).send(issue(user));
  });

  app.post("/login", async (request, reply) => {
    const input = LoginInput.parse(request.body);
    const user = await UserModel.findOne({ email: input.email.toLowerCase() });

    // Same message for unknown user / Google-only user / wrong password, to avoid account enumeration.
    const invalid = () => reply.code(401).send({ error: "invalid_credentials", message: "Invalid email or password" });
    if (!user || !user.passwordHash) return invalid();
    if (!(await verifyPassword(input.password, user.passwordHash))) return invalid();

    return reply.send(issue(user));
  });

  /**
   * Sliding session: exchanges a still-valid session token for a fresh one with a new expiry.
   * Expired tokens cannot be refreshed; the user logs in again.
   * Re-reads the user so a deleted account stops getting new tokens.
   */
  app.post("/refresh", { preHandler: app.authenticate }, async (request, reply) => {
    const user = await UserModel.findById(request.user.sub);
    if (!user) return reply.code(401).send({ error: "unauthorized", message: "Account no longer exists" });
    return reply.send(issue(user));
  });

  app.get("/me", { preHandler: app.authenticate }, async (request) => {
    const user = await UserModel.findById(request.user.sub).lean();
    if (!user) throw notFound("User");
    return toAuthUser(user);
  });

  // ---------- Google SSO (authorization code flow, state signed as a short-lived JWT) ----------

  app.get("/google", async (_request, reply) => {
    if (!googleEnabled(cfg)) {
      return reply.code(404).send({ error: "not_configured", message: "Google SSO is not configured" });
    }
    const state = app.jwt.sign(
      { sub: "oauth", email: "", purpose: "oauth-state", nonce: randomBytes(16).toString("hex") },
      { expiresIn: "10m" },
    );
    return reply.redirect(buildGoogleAuthUrl(cfg, state));
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    "/google/callback",
    async (request, reply) => {
      const webBase = cfg.WEB_ORIGIN.split(",")[0].trim().replace(/\/$/, "");
      const fail = (reason: string) => reply.redirect(`${webBase}/login?error=${encodeURIComponent(reason)}`);

      if (!googleEnabled(cfg)) return fail("google_not_configured");
      if (request.query.error) return fail(request.query.error);
      const { code, state } = request.query;
      if (!code || !state) return fail("missing_code");

      try {
        const payload = app.jwt.verify<{ purpose?: string }>(state);
        if (payload.purpose !== "oauth-state") return fail("bad_state");
      } catch {
        return fail("bad_state");
      }

      let profile;
      try {
        profile = await exchangeGoogleCode(cfg, code, app.googleFetch);
      } catch (err) {
        request.log.warn({ err }, "Google code exchange failed");
        return fail("google_exchange_failed");
      }
      if (!profile.emailVerified) return fail("email_not_verified");

      // Link to an existing email/password account only when Google has verified the address.
      let user = await UserModel.findOne({ googleId: profile.sub });
      if (!user) {
        user = await UserModel.findOne({ email: profile.email });
        if (user) {
          user.googleId = profile.sub;
          user.avatar = user.avatar ?? profile.picture;
          await user.save();
        } else {
          user = await UserModel.create({
            email: profile.email,
            name: profile.name,
            googleId: profile.sub,
            avatar: profile.picture,
          });
        }
      }

      const session = issue(user);
      // Token travels in the URL fragment so it never hits server logs or Referer headers.
      return reply.redirect(`${webBase}/auth/callback#token=${encodeURIComponent(session.token)}`);
    },
  );
};
