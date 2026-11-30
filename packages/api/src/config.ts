import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Load the repo-root .env (gitignored) when running from packages/api, and also a local .env if present.
loadDotenv({ path: [resolve(fileURLToPath(new URL("../../../.env", import.meta.url))), ".env"], quiet: true });

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  API_HOST: z.string().default("0.0.0.0"),
  WEB_ORIGIN: z.string().default("http://localhost:5173"),
  // Public base URL of the API as seen by the browser (used to build Google redirect URIs)
  PUBLIC_API_URL: z.string().default("http://localhost:4000"),

  MONGO_URI: z.string().default("mongodb://localhost:27017/discursus"),

  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 chars").default("dev-only-insecure-secret-change-me"),
  JWT_EXPIRES_IN: z.string().default("7d"),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  LLM_PROVIDER: z.string().default("none"),
  LLM_MODEL: z.string().optional(),
  LLM_TIMEOUT_MS: z.string().optional(),
  LLM_MAX_RETRIES: z.string().optional(),
  OLLAMA_BASE_URL: z.string().optional(),
  OPENAI_BASE_URL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_JSON_MODE: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_BASE_URL: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_BASE_URL: z.string().optional(),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.JWT_SECRET.startsWith("dev-only")) {
    throw new Error("Refusing to start in production with the default JWT_SECRET");
  }
  return parsed.data;
}

export const googleEnabled = (cfg: AppConfig): boolean => Boolean(cfg.GOOGLE_CLIENT_ID && cfg.GOOGLE_CLIENT_SECRET);
