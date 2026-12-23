# elysia-better-auth-tempate ![Bun](https://img.shields.io/badge/Bun-1.4.2-black?logo=bun&logoColor=white) ![Elysia](https://img.shields.io/badge/Elysia-1.4.34-blue) ![Biome](https://img.shields.io/badge/Biome-2.6.12-green)

Elysia boilerplate + Better Auth + Postgres DB.
Starter Elysia/Bun backend with Better Auth, Prisma (Postgres), React Email/Resend, clustering, rate limiting, CORS, logging, OpenAPI docs, and admin/role enforcement.

## Structure
- `src/app.ts` – Elysia app factory (prefix `/`), middleware, routes.
- `src/index.ts` – cluster bootstrap/startup.
- `src/modules/` – auth, admin, email and system routes, with feature-specific models and services.
- `src/plugins/` – session and admin access, documentation guard and security headers.
- `src/jobs/` – daily cleanup, scheduled by the cluster primary or standalone server.
- `src/schemas/` – shared API response contracts.
- `src/lib/` – Prisma client, logger.
- `src/config/` – env parsing and normalized config.
- `src/utils/` – shared error responses and encryption.
- `prisma/` – Prisma schema, migrations, seed.

## Overview / Architecture
- **Framework/runtime**: Elysia on Bun with clustering (`cluster`), rate limiting, CORS, security headers, and OpenAPI docs at `/docs`.
- **Auth**: Better Auth (email/password) with JWT/bearer, admin plugin, sessions + refresh tokens (hashed/digested), logout/revoke endpoints, and email verification toggle.
- **Data**: Prisma/Postgres (users/accounts/sessions/refresh tokens). Seed creates an admin user.
- **Email**: React Email templates with Resend sender.
- **Logging**: `elysia-logger`; environment-driven levels.
- **Routing**: API served under `/`; routes split by domain in `src/modules`.
- **Prisma 7 config**: datasource URL lives in `prisma.config.ts` (not `schema.prisma`). Migrations require `DATABASE_URL`; runtime uses the Prisma Postgres adapter (`@prisma/adapter-pg`) with `pg` pool.

```mermaid
flowchart LR
  Client[Client / API Consumer] -->|HTTP| Elysia[Elysia App]
  Elysia --> Routes[Routes: auth/admin/email/system]
  Routes --> Auth[Better Auth]
  Routes --> Services[Services: email/tokens/refresh]
  Auth --> Prisma[Prisma Client]
  Services --> Prisma
  Prisma --> Postgres[(Postgres DB)]
  Services --> Resend[Resend Email API]
  Elysia --> Docs[/docs OpenAPI/]
```

## Features
- Better Auth (email/password) with JWT/bearer, admin plugin, session/refresh token flows, logout/revoke endpoints, and role sync.
- Prisma/Postgres schema (users/accounts/sessions/refresh tokens) with seed admin user.
- React Email + Resend send endpoint.
- Docker Compose for Postgres; clustering via Node `cluster`; structured logging via elysia-logger.
- OpenAPI docs at `/docs`.

## Setup
1. Install Bun 1.4.2+ (recommended via `asdf` with `.tool-versions`), then dependencies: `bun install --frozen-lockfile`
2. Copy `.env.example` to `.env` and set:
   - Required: `DATABASE_URL`, `JWT_SECRET` (or `BETTER_AUTH_SECRET`, 32+ chars), `APP_ENCRYPTION_KEY` (32-byte base64/hex), `AUTH_BASE_URL`, `CORS_ORIGINS` (explicit origins in prod, not `*`).
   - Auth/Admin: `ADMIN_ROLE`, `ADMIN_EMAILS`, `EMAIL_VERIFICATION` (send), `EMAIL_VERIFICATION_ENFORCE` (block login until verified), `SIGNUP_MIN_PASSWORD_LENGTH`, `SIGNUP_PWNED_CHECKS`, `SIGNUP_RATE_LIMIT_WINDOW_MS`, `SIGNUP_RATE_LIMIT_MAX`.
   - Email: `RESEND_API_KEY`, `EMAIL_FROM` if using emails.
3. Start Postgres: `docker compose up -d db`
4. Generate the Prisma client with `bun run prisma:generate`.
5. Run `bunx prisma migrate deploy`. For a new development database, run `bun run prisma:seed` to create the initial admin.
6. Run: `bun --watch src/index.ts` (or `docker compose up --build`)
7. Commits: follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0-beta.4/) for commit messages.

## Upgrading and testing

Keep Elysia on 1.x with `elysia-rate-limit` 4.6.3. Version 5 targets Elysia 2.
Keep the Prisma CLI, client and PostgreSQL adapter on matching versions.

Before starting the upgraded app, apply the migration with `bunx prisma migrate deploy`.
The migrations add Better Auth plugin fields and bind refresh tokens to sessions. Pre-upgrade refresh tokens have no session ID and cannot be exchanged. Sign in again for a new pair. Keep your existing secrets so stored keys remain readable.

Import `App` as a type from `src/app.ts` for Eden clients. The OpenAPI document describes the custom routes and hides the Better Auth wildcard handler.

Run `bun run lint`, `bun run check` and `bun test`. The signup and login test needs a dedicated PostgreSQL database. It writes test signing keys, so use a separate database from the application.

```sh
export TEST_DATABASE_URL=postgresql://localhost/elysia_test
DATABASE_URL="$TEST_DATABASE_URL" bunx prisma migrate deploy
bun test
```

## Key Endpoints (prefix `/`)
- Auth: `/auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/refresh/revoke`, `/auth/logout`, `/auth/logout-all`, `/auth/session/revoke`, `/auth/sessions`, `/auth/me`
- Admin: `/admin/users?page=1&limit=25` returns profile fields only. The maximum page size is 100.
- Email: `/email/send` requires admin access and allows five sends per admin per minute.
- System: `/health`
- Docs: `/docs` and `/docs/json` require admin access in production.

## Authentication and operations

- Use the Better Auth session cookie for protected routes. The custom access JWT is for consumers that verify its issuer and audience. It does not replace the session cookie. Issued JWTs remain valid until they expire.
- Send the refresh token with its original session. Rotation is single use. `/auth/logout` signs out the current session and `/auth/logout-all` revokes all sessions for the user.
- `EMAIL_VERIFICATION_ENFORCE=true` enables verification emails and blocks sign-in until verification. Either email verification flag requires `RESEND_API_KEY`. Request a reset via `POST /auth/forgot-password` with an email address.
- Signup limits apply across workers to both signup routes. PostgreSQL counts requests in fixed windows by peer IP. Behind a reverse proxy the peer may be shared. Set limits accordingly.
- Production requires an HTTPS `AUTH_BASE_URL`, explicit CORS origins and non-example secrets. Use a 32-byte hex or base64 encryption key. Keep it stable across deployments.
- SIGTERM and SIGINT stop worker replacement. Workers have seven seconds to drain requests and disconnect Prisma. The primary enforces an eight-second deadline.
- CI runs `bun audit --audit-level=high`. Recheck dependency overrides when upgrading Prisma or React Email.

## Notes
- Refresh tokens are hashed and SHA-256 digested with max 5 active per user.
- Roles: Prisma `User.role` (default `user`); seed creates admin. Admin checks use `ADMIN_ROLE` and optional verified-email allowlist (`ADMIN_EMAILS`). The Better Auth admin plugin itself uses roles.

## Contributing
- Open to contributions and suggestions. Feel free to open issues or PRs.

## References
- Elysia best practices: https://elysiajs.com/essential/best-practice
- Better Auth docs: https://www.better-auth.com/docs/introduction
