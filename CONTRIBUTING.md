# Contributing

Thanks for looking at Discursus. Small, focused pull requests get merged fastest.

## Ground rules

- No real personal data in code, fixtures, screenshots or tests. Use synthetic transcripts.
- No secrets in commits. Use `.env` (gitignored) and add new variables to `.env.example` with a comment.
- Shared shapes (requests and responses) live in `packages/shared`. Change them there first.
- New LLM backends go in `packages/llm-adapters/src/providers/` and must implement `LLMProvider`.

## Workflow

1. Open an issue or describe the change in the PR.
2. Branch from `main`.
3. Keep the change scoped. Update `BLOG.md` if you make a technology or architecture choice (see the format at the top of that file).
4. Make sure these pass before you open the PR:

```bash
pnpm -r run build
pnpm -r run test
pnpm -r run typecheck
```

## Tests

- `packages/shared` and `packages/llm-adapters`: pure unit tests, no network.
- `packages/api/test/app.test.ts`: HTTP surface without a database.
- `packages/api/test/integration.test.ts`: full flows against an in-memory MongoDB.
- `packages/web/test`: client-side helpers.

Add a test for every bug fix. Prefer testing behaviour at the HTTP or function boundary over implementation details.

## Style

- TypeScript strict mode. Avoid `any`.
- Validate all external input with Zod at the boundary (routes, LLM output, file imports).
- Keep routes thin. Parsing and prompt logic live in their own modules.
