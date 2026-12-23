# Elysia Better Auth Template

A Bun API with Elysia 1.x, Better Auth, Prisma 7 and PostgreSQL 17. It includes session and token flows, admin routes, React Email templates, OpenAPI and a clustered server.

## Start a new project

Install Bun 1.4.2 and Docker with Compose v2. In a fresh checkout run

```sh
bun run setup
bun run dev
```

Setup creates a private `.env` with independent random secrets, installs locked packages, starts local Postgres, waits for readiness, generates Prisma Client and applies migrations. It preserves existing configuration and never creates a default admin. If port 5432 is taken, set `DB_PORT=55432` on the first setup run.

Open [the API docs](http://localhost:3000/docs) or check [readiness](http://localhost:3000/health/ready). To run the whole stack in containers, stop the local API and run `docker compose up --build --wait`. The database and app bind to loopback. The migration container exits successfully before the app starts. Stop with `docker compose down` to retain data.

### Personalize the template

1. Rename the package in `package.json`, then run `bun install` to update the lockfile. Set `APP_NAME` in `.env` for API documentation, auth, emails and logs.
2. Set `AUTH_BASE_URL` to the API origin and `CORS_ORIGINS` to a comma-separated list of allowed browser origins. Adjust both when changing ports.
3. Set `RESEND_API_KEY` and a verified `EMAIL_FROM` sender before using email. Either verification flag requires an API key. `EMAIL_VERIFICATION_ENFORCE=true` also blocks unverified logins.
4. To bootstrap an admin, provide `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` through your environment, run `bun run db:seed`, then remove the seed variables. Use at least 12 characters and respect the configured signup minimum. The seed uses Better Auth and marks the address verified, so use an address you control. Reruns preserve existing admins and refuse to promote ordinary users.

## Commands

| Command | Purpose |
| --- | --- |
| `bun run setup` | Initialize the local Compose database and generated client |
| `bun run dev` / `bun start` | Start with file watching or run normally |
| `bun run test` | Run tests, skipping database cases unless `TEST_DATABASE_URL` is set |
| `bun run test:integration` | Generate, migrate and run the full suite on disposable Postgres |
| `bun run verify` | Check formatting, lint, types, tests and high or critical advisories |
| `bun run db:migrate` | Apply committed migrations to `DATABASE_URL` |
| `bun run prisma:migrate` | Author a migration against a development database |
| `bun run prisma:generate` | Regenerate the client after schema changes |
| `bun run db:seed` / `bun run db:studio` | Bootstrap an admin or open Prisma Studio |
| `bun run email:dev` | Preview templates on port 3001 |

The integration command starts and removes a temporary PostgreSQL container by default. If you set `TEST_DATABASE_URL`, it migrates and writes to **that database** instead. Use a dedicated test database only. The tests persist test signing keys. CI uses a separate service database, checks schema drift and audits dependencies on pull requests, main pushes and a weekly schedule. Dependabot checks Bun, Docker and GitHub Actions weekly.

## Existing installations

Back up the database and test the upgrade on a copy first. Stop old app processes before applying these migrations because older versions write columns that are removed. Preserve your original auth secret and encryption key. `JWT_SECRET` takes precedence over `BETTER_AUTH_SECRET`.

- For an existing Compose volume, set `POSTGRES_PASSWORD` to the current database password and keep `DATABASE_URL` consistent. Use URL-safe characters in the Compose password. Changing the environment alone does not rotate the password on an initialized volume. Remove any obsolete PostgREST container from the old deployment. PostgREST is no longer included.
- For an external database, configure `DATABASE_URL` directly. Local setup deliberately targets only the Compose database. Run `bun install --frozen-lockfile`, `bun run prisma:generate` and `bun run db:migrate` before starting the new version.
- The credential migration moves supported legacy hashes to Better Auth credential accounts in a transaction. It aborts on an unknown format or conflicting account. Reconcile any conflict against your backup before resolving the failed migration. The old published seed password is disabled. Use password recovery or create a new admin with a different address.
- Refresh tokens must belong to their original session. Older tokens without a session ID are revoked. Sign in again to obtain a new pair. The migration preserves the unique SHA-256 digest and drops the redundant bcrypt copy.

## Application layout

- `src/app.ts` composes the app and exports its type for Eden. `src/index.ts` runs the cluster and `src/server.ts` manages the HTTP server.
- `src/modules/` contains auth, admin, email and system endpoints. Keep request and response models alongside their feature. `src/schemas/` holds common contracts.
- `src/plugins/` holds access control, headers, observability and docs protection. `src/config/` validates environment settings. `src/lib/` contains shared database, rate limit and logging code.
- `src/jobs/` schedules daily cleanup once per cluster. `src/emails/` contains React Email templates. `prisma/` holds schema, migrations and seed. Feature tests live in `tests/`.

## API behavior

- `/auth/signup` and `/auth/login` establish Better Auth sessions. Use the session cookie for protected routes. The custom access JWT is for consumers verifying its issuer and audience and stays valid until expiry.
- POST `/auth/change-password` with `currentPassword`, `newPassword` and optionally `revokeOtherSessions: true` to replace all sessions with a fresh cookie. Sign in again for a new refresh token. POST `/auth/change-email` with `newEmail` to send a confirmation link to the new address. Resend must be configured. The existing address stays active until verification.
- GET `/auth/sessions` lists device metadata without session tokens. Use the returned ID with DELETE `/auth/sessions/:id` to revoke one session and its refresh tokens.
- `/auth/refresh` accepts a single-use token with its issuing session. At most five active refresh tokens are retained per user. `/auth/logout` signs out the current session and `/auth/logout-all` revokes all sessions.
- `/auth/forgot-password` sends a 30-minute link to the built-in reset form when Resend is configured. Verification links land on `/auth/email-verified`. Set `AUTH_BASE_URL` to the public API origin. `/auth/reset-password` accepts a token and new password. `/docs/json` covers the custom endpoints and omits the Better Auth wildcard handler.
- `/admin/users?page=1&limit=25` returns profile fields with a maximum page size of 100. `/email/send` allows five sends per admin per minute. Both require the admin role or a verified address on `ADMIN_EMAILS`. Better Auth's own admin plugin uses roles. Role admins can POST `{ "userId": "..." }` to `/auth/admin/ban-user` or `/auth/admin/unban-user`. Banning removes sessions and their refresh tokens. Unbanning requires a new login.

### Try authenticated requests in OpenAPI

Open `/docs` on the API origin and run `POST /auth/login`. The browser keeps the session cookie for `GET /auth/me` and other protected requests. For bearer authentication, copy the login response header `set-auth-token` into **Authorize → sessionBearer** without a prefix. Keep this credential private. The separate `accessToken` JWT cannot authenticate these routes. Production docs require an existing admin session.

## Deployment and observability

Build the default Docker target for the unprivileged API runtime. Build `--target migrate` separately for a one-shot migration job with `DATABASE_URL`. The production runtime omits development tools. Local Compose defaults to development mode. In production set `NODE_ENV=production`, an HTTPS `AUTH_BASE_URL`, explicit CORS origins, a strong auth secret and a stable 32-byte hex or base64 encryption key. Protect the admin-only production documentation behind your normal access controls.

- `GET /health` checks process liveness. `GET /health/ready` requires all bundled Prisma migrations to be applied, no unresolved migrations, and readable user, session and rate-limit tables. It returns 503 until ready. Neither consumes the request quota.
- Each worker and the cleanup process can use up to `DB_POOL_MAX` PostgreSQL connections (default 5). Budget for `(workers + 1) × DB_POOL_MAX` per replica plus migrations and operations. `DB_CONNECT_TIMEOUT_MS` defaults to 3000.
- Global and signup limits are fixed windows shared through PostgreSQL. They count failed requests too. By default only the socket address counts. Set `TRUSTED_PROXIES` to a comma-separated list of proxy IPs or CIDRs only if each proxy appends or overwrites `X-Forwarded-For` with its peer. The first untrusted address from the right identifies the client for limits and sessions.
- JSON logs include a generated `X-Request-ID`, route, status and elapsed time. Configure `LOG_LEVEL` and optionally set `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` to an OTLP/HTTP JSON logs endpoint including `/v1/logs`. Error export is disabled by default and best effort. HTTP failures (5xx) include an `exception.type` for grouping and a request ID for correlation. The exporter excludes request bodies, query strings, raw exception text and stack traces.
- SIGINT and SIGTERM stop worker replacement. Workers have seven seconds to drain. The primary stops cleanup and enforces an eight-second deadline.

See [Elysia best practices](https://elysiajs.com/essential/best-practice), [Better Auth](https://better-auth.com/docs/introduction) and [Prisma migrations](https://www.prisma.io/docs/orm/prisma-migrate). Contributions are welcome. Follow the commit format in [AGENTS.md](AGENTS.md).
