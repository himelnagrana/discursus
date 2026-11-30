# Discursus

Conversation and interview intelligence. Capture or import conversations, store them with their participants, analyse them with an LLM, and generate ordered question sets from a participant profile and a purpose.

Status: Phase 1 (two-person conversations).

## Features (Phase 1)

- Email/password login, and Google SSO (untested against live Google, see setup below)
- Participant profiles
- Step-by-step conversation builder (details, participants, question and answer pairs)
- Transcript import from plain text, Markdown, JSON exports, and WebVTT or SRT captions (Gemini notes, Meet, Teams, etc.)
- LLM analysis: summary, sentiment, insights, scoring
- LLM question generation with order, categories and optional expected answers

Planned: N-participant conversations (Phase 2), Chrome extension for Google Meet (Phase 3), Slack and Teams (Phase 4).

## Stack

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm workspaces + Turborepo |
| API | Node.js 22+, TypeScript, Fastify 5, Mongoose 9 (MongoDB 7/8) |
| Web | Vite, React 19, React Router, Tailwind CSS 4 |
| Validation | Zod 4, shared between API and web via `@discursus/shared` |
| Auth | JWT sessions, scrypt password hashing, Google OAuth 2.0 (authorization code flow) |
| LLM | Pluggable adapters: Ollama, OpenAI-compatible, Anthropic, Gemini |
| Deploy | Docker Compose (API, web behind nginx, MongoDB, optional Ollama) |

## Repository layout

```
packages/
  shared/          zod schemas and types used by api and web
  llm-adapters/    LLMProvider interface, providers, prompts, JSON extraction
  api/             Fastify API, Mongoose models, transcript parser, Google SSO
  web/             Vite + React SPA
docker/            Dockerfiles, nginx config, docker-compose.yml
```

## Quick start (local, no Docker)

Requirements: Node.js 22+, pnpm 9 (`corepack enable` gives you pnpm), MongoDB 7 running locally (or `docker compose -f docker/docker-compose.yml up mongo`).

```bash
corepack enable
pnpm install
cp .env.example .env            # edit JWT_SECRET and LLM_PROVIDER
pnpm -r run build               # shared and llm-adapters must be built before the API
pnpm --filter @discursus/api dev   # API on http://localhost:4000
pnpm --filter @discursus/web dev   # UI on http://localhost:5173 (proxies /api)
```

Run the tests:

```bash
pnpm -r run build && pnpm -r run test
```

The API integration tests start an in-memory MongoDB via `mongodb-memory-server`, which downloads a `mongod` binary on first install.

## Quick start (Docker)

```bash
cp .env.example .env            # set JWT_SECRET, WEB_ORIGIN=http://localhost:8080, PUBLIC_API_URL=http://localhost:8080
docker compose --env-file .env -f docker/docker-compose.yml up --build
```

Open http://localhost:8080.

Optional local LLM with Ollama (small models, CPU is fine):

```bash
docker compose --env-file .env -f docker/docker-compose.yml --profile local-llm up -d
docker compose --env-file .env -f docker/docker-compose.yml exec ollama ollama pull qwen2.5:3b
# then in .env:  LLM_PROVIDER=ollama
```

If Ollama runs on your host instead of in Docker, set `OLLAMA_BASE_URL=http://host.docker.internal:11434` in `.env` and remove the `OLLAMA_BASE_URL` line from the `api` service in the compose file (or use a private override, see below).

## Choosing an LLM

Set `LLM_PROVIDER` in `.env`:

| Provider | Needs | Notes |
| --- | --- | --- |
| `none` | nothing | Default. Analysis and generation return 503 with a clear message. |
| `ollama` | a running Ollama | Free, local. Default model `qwen2.5:3b`. |
| `openai` | `OPENAI_API_KEY` (optional for local servers) | Any OpenAI-compatible endpoint: set `OPENAI_BASE_URL` for LM Studio, vLLM, llama.cpp server, OpenRouter. |
| `anthropic` | `ANTHROPIC_API_KEY` | Default model `claude-haiku-4-5`. |
| `gemini` | `GEMINI_API_KEY` | Default model `gemini-2.5-flash`. |

`LLM_MODEL` overrides the default model for any provider. `LLM_TIMEOUT_MS` and `LLM_MAX_RETRIES` control the per-call timeout and retries. Keys never reach the browser: the UI only sees the provider name and model.

To add a provider, implement `LLMProvider` in `packages/llm-adapters/src/providers/`, add a case in `factory.ts`, and add a test next to the existing ones.

## Google SSO setup

Status: implemented and covered by tests against a fake Google. Not yet tested against live Google. Treat it as untested until that check is done.

1. In Google Cloud Console, create an OAuth 2.0 Client ID (type: Web application).
2. Add the authorised redirect URI `<PUBLIC_API_URL>/api/auth/google/callback`, for example `http://localhost:4000/api/auth/google/callback` in local dev.
3. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.

If they are unset, the "Continue with Google" path returns 404 and the rest of the app works with email/password.

## Safety measures

This repository is public. Running your own instance means different configuration, not different code. Secrets and personal data stay on your machine.

| What | Where it lives | In git? |
| --- | --- | --- |
| Secrets (JWT secret, Google credentials, LLM API keys) | `.env` | No (gitignored) |
| Database connection | `MONGO_URI` in `.env` | No |
| Database contents | your MongoDB instance (Docker volume or hosted service) | Never |
| LLM provider and model | `LLM_PROVIDER`, `LLM_MODEL` in `.env` | No |
| Local compose changes (extra services, ports, domain) | `docker/docker-compose.override.yml` | No (gitignored) |
| Shared defaults and templates | `.env.example`, `docker-compose.yml` | Yes |

Recommended habits:

- Use synthetic test data. Do not add real transcripts to fixtures.
- When you add a variable, add it to `.env.example` with a comment. Never put real values there.
- Run a secret scanner before publishing a fork. The CI workflow includes gitleaks.

For local compose changes, create `docker/docker-compose.override.yml` and pass both files:

```bash
docker compose --env-file .env -f docker/docker-compose.yml -f docker/docker-compose.override.yml up -d
```

## Security notes

- Passwords are hashed with scrypt (`node:crypto`), salted per user.
- Login errors do not reveal whether an email exists.
- Google SSO uses a signed, short-lived `state` token. The session token is returned in the URL fragment, which the browser never sends to the server or logs.
- Every query is scoped by the authenticated user id. Cross-user access returns 404.
- The API refuses to start in `production` with the default `JWT_SECRET`.
- LLM calls have a timeout and bounded retries (`LLM_TIMEOUT_MS`, `LLM_MAX_RETRIES`). Retries only apply to timeouts, network errors, 429 and 5xx.

## API overview

All routes are under `/api`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Email/password |
| GET | `/auth/google`, `/auth/google/callback` | Google SSO |
| GET | `/auth/me` | Current user |
| POST | `/auth/refresh` | Exchange a valid session token for a fresh one (sliding session) |
| GET/POST | `/participants` | List, create |
| GET/PUT/DELETE | `/participants/:id` | Read, update, delete |
| GET/POST | `/conversations` | List, create |
| POST | `/conversations/import` | Import a transcript |
| GET/PUT/DELETE | `/conversations/:id` | Read, update, delete (cascades) |
| GET/POST | `/conversations/:id/messages` | List, append (one or many) |
| PUT/DELETE | `/conversations/:id/messages/:mid` | Edit, delete a line |
| POST | `/conversations/:id/analyze` | Run LLM analysis |
| GET | `/conversations/:id/analyses` | Stored analyses |
| POST | `/questions/generate` | Generate a question set |
| GET | `/questions/templates`, `/questions/templates/:id` | Saved sets |
| GET | `/llm/status` | Active provider and model |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
