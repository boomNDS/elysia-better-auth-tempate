<INSTRUCTIONS>
Use llms/elysia-llms.txt as the primary reference for framework details and conventions.

Recommended skills (when installed)

- Use `ponytail` for routine fixes and dependency updates. Keep the change focused, preserve auth checks, and test the affected behavior.
- Use `codebase-design` when changing how routes, services, and Prisma interact. Keep database details behind a small interface that callers can test through.
- If you're unsure which Matt Pocock skill fits, invoke `/ask-matt` manually to choose a workflow.

Architecture

- Compose Elysia 1.x routes in `src/app.ts` using chained plugins so the exported App type includes all routes.
- Keep HTTP handling in `src/modules/<feature>/index.ts`, feature schemas in `model.ts` and business logic in focused services. Only create files a feature needs.
- Keep reusable guards in `src/plugins`, shared infrastructure in `src/lib` and environment parsing in `src/config`. Schedule jobs outside the app factory.
- Update the matching feature test in `tests/`. Keep Prisma CLI, client and adapter versions aligned. Preserve existing migrations and review data transitions before dropping columns.

Verification

- Run `bun run check` and `bun run lint`. Use `bun run format` to apply formatting.
- Run `bun run prisma:generate` before type checking after a fresh install or Prisma schema change.
- Add a focused regression test for bug fixes and run `bun test`.
- Use `bun run verify` for the local checks and `bun run test:integration` for database behavior. Only set `TEST_DATABASE_URL` to a dedicated disposable database.

Follow the Conventional Commits format when writing commit messages.

Commit format:
<type>(<scope>): <subject>

Rules:
- Header is mandatory; keep under 100 chars.
- Blank line between header/body/footer.
- Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore.
- Scope optional. Subject imperative, lowercase, no period.
- Breaking changes in footer: BREAKING CHANGE: <description>.

Examples:
feat(auth): add login validation
fix: resolve memory leak in data stream
feat(api): remove deprecated v1 endpoints
BREAKING CHANGE: v1 endpoints removed; use v2
</INSTRUCTIONS>
