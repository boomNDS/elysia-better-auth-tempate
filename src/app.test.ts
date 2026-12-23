import { expect, test } from "bun:test";

const database = process.env.TEST_DATABASE_URL;
Object.assign(process.env, {
	NODE_ENV: "test",
	LOG_LEVEL: "warn",
	APP_NAME: "Test App",
	CORS_ORIGINS: "http://localhost",
	ADMIN_EMAILS: "",
	ADMIN_ROLE: "admin",
	DATABASE_URL: database ?? "postgresql://localhost:1/unused",
	APP_ENCRYPTION_KEY: "ab".repeat(32),
	JWT_SECRET: "test-only-static-key-for-persisted-jwks-123456789",
	AUTH_BASE_URL: "http://localhost",
	EMAIL_VERIFICATION: "false",
	EMAIL_VERIFICATION_ENFORCE: "false",
	SIGNUP_RATE_LIMIT_MAX: "5",
	SIGNUP_PWNED_CHECKS: "false",
	RESEND_API_KEY: "",
});
delete process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
const { createApp } = await import("./app");
const app = createApp();
const request = (path: string, init?: RequestInit) =>
	app.handle(new Request(`http://localhost${path}`, init));

test("production docs and schema require authentication", async () => {
	const { appConfig } = await import("./config");
	const previous = appConfig.nodeEnv;
	try {
		appConfig.nodeEnv = "production";
		const production = createApp();
		for (const path of ["/docs", "/docs/json"]) {
			const response = await production.handle(
				new Request(`http://localhost${path}`),
			);
			expect(response.status).toBe(401);
		}
	} finally {
		appConfig.nodeEnv = previous;
	}
});

test("health endpoint responds", async () => {
	expect(await (await request("/health")).json()).toMatchObject({
		status: "ok",
	});
});

test("Better Auth accepts the Prisma plugin schema", async () => {
	const response = await request("/auth/get-session");
	expect(response.status).toBe(200);
	expect(await response.json()).toBeNull();
});

test("anonymous callers cannot read the current user", async () => {
	expect((await request("/auth/me")).status).toBe(401);
});

test("anonymous callers cannot send email", async () => {
	expect(
		(
			await request("/email/send", {
				method: "POST",
				headers: {
					origin: "http://localhost",
					"content-type": "application/json",
				},
				body: JSON.stringify({ to: "test@example.com" }),
			})
		).status,
	).toBe(401);
});

test.skipIf(!database)("signup, login and authenticated session", async () => {
	const { prisma } = await import("./lib/prisma");
	const email = `${crypto.randomUUID()}@example.com`;
	const password = `Test-pass1!${crypto.randomUUID()}`;
	const post = (path: string, body: object) =>
		request(path, {
			method: "POST",
			headers: {
				origin: "http://localhost",
				"content-type": "application/json",
			},
			body: JSON.stringify(body),
		});
	try {
		const signup = await post("/auth/signup", {
			email,
			password,
			name: "Test",
		});
		expect(signup.status).toBe(200);
		const initial = (await signup.json()) as { refreshToken: string };
		expect({ ...initial }).toMatchObject({
			user: { email },
			refreshToken: expect.any(String),
		});
		const denied = await post("/auth/login", {
			email,
			password: "incorrect-test-password",
		});
		expect(denied.status).toBe(401);
		expect(await denied.json()).toMatchObject({
			code: "INVALID_EMAIL_OR_PASSWORD",
		});
		expect(
			(
				await post("/auth/forgot-password", {
					email: `${crypto.randomUUID()}@example.com`,
				})
			).status,
		).toBe(200);
		const login = await post("/auth/login", { email, password });
		expect(login.status).toBe(200);
		expect(login.headers.get("x-frame-options")).toBe("DENY");
		expect(login.headers.get("access-control-allow-origin")).toBe(
			"http://localhost",
		);
		const signedIn = (await login.json()) as { refreshToken: string };
		expect({ ...signedIn }).toMatchObject({
			accessToken: expect.any(String),
		});
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		const me = await request("/auth/me", { headers: { cookie } });
		const sessions = await request("/auth/sessions", { headers: { cookie } });
		expect(sessions.status).toBe(200);
		expect(await sessions.json()).toMatchObject({ viewer: { email } });
		const admin = await request("/admin/users", { headers: { cookie } });
		expect(admin.status).toBe(403);
		await prisma.user.update({ where: { email }, data: { role: "admin" } });
		const listing = await request("/admin/users?limit=1", {
			headers: { cookie },
		});
		expect(listing.status).toBe(200);
		const { users } = (await listing.json()) as { users: object[] };
		expect(users).toHaveLength(1);
		expect(Object.keys(users[0]).sort()).toEqual([
			"banned",
			"createdAt",
			"email",
			"emailVerified",
			"id",
			"lastLoginAt",
			"name",
			"role",
		]);
		expect(me.status).toBe(200);
		expect(await me.json()).toMatchObject({ session: { user: { email } } });
		const refresh = (
			path: string,
			refreshToken: string,
			sessionCookie = cookie,
		) =>
			request(path, {
				method: "POST",
				headers: { cookie: sessionCookie, "content-type": "application/json" },
				body: JSON.stringify({ refreshToken }),
			});
		expect((await refresh("/auth/refresh", initial.refreshToken)).status).toBe(
			401,
		);
		expect(
			(await refresh("/auth/refresh/revoke", initial.refreshToken)).status,
		).toBe(404);
		const results = await Promise.all([
			refresh("/auth/refresh", signedIn.refreshToken),
			refresh("/auth/refresh", signedIn.refreshToken),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
		expect(
			(await request("/auth/logout", { method: "POST", headers: { cookie } }))
				.status,
		).toBe(200);
		const originalCookie = signup.headers
			.getSetCookie()
			.map((v) => v.split(";")[0])
			.join("; ");
		expect(
			(await refresh("/auth/refresh", initial.refreshToken, originalCookie))
				.status,
		).toBe(200);
		const logoutAll = await request("/auth/logout-all", {
			method: "POST",
			headers: { cookie: originalCookie },
		});
		expect(logoutAll.status).toBe(200);
		expect(await prisma.session.count({ where: { user: { email } } })).toBe(0);
		expect(
			await prisma.refreshToken.count({ where: { user: { email } } }),
		).toBe(0);
	} finally {
		await prisma.rateLimit.deleteMany({
			where: { key: { startsWith: "signup:unknown:" } },
		});
		await prisma.user.deleteMany({ where: { email } });
	}
});

test.skipIf(!database)("signup paths share the same limit", async () => {
	const { prisma } = await import("./lib/prisma");
	const { appConfig } = await import("./config");
	const previous = appConfig.signupRateLimitMax;
	appConfig.signupRateLimitMax = 1;
	try {
		const post = (path: string) =>
			request(path, {
				method: "POST",
				headers: {
					origin: "http://localhost",
					"content-type": "application/json",
				},
				body: "{}",
			});
		expect((await post("/auth/signup")).status).toBe(400);
		const blocked = await post("/auth/sign-up/email");
		expect(blocked.status).toBe(429);
		expect(await blocked.json()).toMatchObject({ code: "RATE_LIMITED" });
		expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
	} finally {
		appConfig.signupRateLimitMax = previous;
		await prisma.rateLimit.deleteMany({
			where: { key: { startsWith: "signup:unknown:" } },
		});
	}
});

test.skipIf(!database)(
	"verification blocks sessions and token issuance until verified",
	async () => {
		const { prisma } = await import("./lib/prisma");
		const { authService } = await import("./modules/auth/service");
		const options = authService.options.emailAndPassword;
		const previous = options.requireEmailVerification;
		const email = `${crypto.randomUUID()}@example.com`;
		const password = `Test-1!${crypto.randomUUID()}`;
		const post = (path: string) =>
			request(path, {
				method: "POST",
				headers: {
					origin: "http://localhost",
					"content-type": "application/json",
				},
				body: JSON.stringify({ email, password, name: "Test" }),
			});
		try {
			options.requireEmailVerification = true;
			const signup = await post("/auth/signup");
			expect(signup.status).toBe(200);
			expect(signup.headers.has("set-cookie")).toBe(false);
			expect(await signup.json()).not.toHaveProperty("accessToken");
			expect((await post("/auth/login")).status).toBe(403);
			expect((await post("/auth/sign-in/email")).status).toBe(403);
			expect(await prisma.session.count({ where: { user: { email } } })).toBe(
				0,
			);
			expect(
				await prisma.refreshToken.count({ where: { user: { email } } }),
			).toBe(0);
		} finally {
			options.requireEmailVerification = previous;
			await prisma.rateLimit.deleteMany({
				where: { key: { startsWith: "signup:unknown:" } },
			});
			await prisma.user.deleteMany({ where: { email } });
		}
	},
);

test("production configuration validates origins, key format and limits", async () => {
	const { envSchema } = await import("./config/env");
	const valid = {
		NODE_ENV: "production",
		DATABASE_URL: "postgresql://localhost/test",
		JWT_SECRET: crypto.randomUUID(),
		APP_ENCRYPTION_KEY: "aa".repeat(32),
		CORS_ORIGINS: "https://example.com",
		AUTH_BASE_URL: "https://api.example.com",
	};
	expect(envSchema.safeParse(valid).success).toBe(true);
	for (const override of [
		{ WORKERS: "-1" },
		{ LOG_LEVEL: "other" },
		{ DB_POOL_MAX: "0" },
		{ CORS_ORIGINS: "bad" },
		{ ADMIN_ROLE: "user" },
		{ ADMIN_EMAILS: "abc" },
		{ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "file:///tmp/test" },
		{ PORT: "65536" },
		{ SIGNUP_RATE_LIMIT_MAX: "0" },
		{ RATE_LIMIT_WINDOW_MS: "-10" },
		{ APP_ENCRYPTION_KEY: "z".repeat(64) },
		{ CORS_ORIGINS: "*" },
		{ AUTH_BASE_URL: "http://example.com" },
		{ EMAIL_VERIFICATION_ENFORCE: "true" },
	]) {
		expect(envSchema.safeParse({ ...valid, ...override }).success).toBe(false);
	}
});

test("auth responses keep separate cookies", async () => {
	const { Elysia } = await import("elysia");
	const { mergeAuthHeaders } = await import("./modules/auth/auth-headers");
	const cookies = [
		"session=abc; Path=/; HttpOnly",
		"other=; Expires=Thu, 01 Jan 1970 00:00:00 GMT",
	];
	const fixture = new Elysia().get("/", ({ set }) => {
		const headers = new Headers();
		for (const cookie of cookies) headers.append("set-cookie", cookie);
		mergeAuthHeaders(set.headers, headers);
		return { ok: true };
	});
	expect(
		(
			await fixture.handle(new Request("http://localhost/"))
		).headers.getSetCookie(),
	).toEqual(cookies);
});

test("app factories do not schedule background cleanup", () => {
	expect(app.store).not.toHaveProperty("cron");
});

test("OpenAPI documents custom auth routes without the passthrough", async () => {
	const { paths } = (await (await request("/docs/json")).json()) as {
		paths: Record<string, unknown>;
	};
	expect(paths["/auth/login"]).toHaveProperty("post.responses.401");
	expect(paths["/health"]).toHaveProperty("get.responses.200");
	expect(paths["/admin/users"]).toHaveProperty("get.responses.403");
	expect(
		Object.keys(paths).filter((path) => path.startsWith("/auth/")),
	).toHaveLength(11);
	expect(paths["/auth/*"]).toBeUndefined();
});

test("Eden infers health data and protected route errors", async () => {
	const { treaty } = await import("@elysiajs/eden");
	const client = treaty(app);
	const health = await client.health.get();
	if (health.error) throw new Error("Health check failed");
	const status: "ok" = health.data.status;
	const uptime: number = health.data.uptimeMs;
	expect(status).toBe("ok");
	expect(uptime).toBeGreaterThanOrEqual(0);
	const me = await client.auth.me.get();
	if (me.error?.status !== 401)
		throw new Error("Expected unauthorized session");
	const code: string = me.error.value.code;
	expect(code).toBe("UNAUTHORIZED");
	const list = await client.admin.users.get({ query: { page: 1, limit: 10 } });
	expect(list.status).toBe(401);
});

test.skipIf(!database)(
	"seed is idempotent and creates a working admin credential",
	async () => {
		const { seedAdmin } = await import("../prisma/seed");
		const { prisma } = await import("./lib/prisma");
		const email = `${crypto.randomUUID()}@example.com`;
		const password = crypto.randomUUID();
		try {
			const id = await seedAdmin(email, password);
			expect(await seedAdmin(email, crypto.randomUUID())).toBe(id);
			const r = await request("/auth/login", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ email, password }),
			});
			expect(r.status).toBe(200);
			expect(await r.json()).toMatchObject({
				user: { role: "admin", emailVerified: true },
			});
			await prisma.user.update({ where: { id }, data: { role: "user" } });
			await expect(seedAdmin(email, password)).rejects.toThrow(
				"Refusing to promote",
			);
		} finally {
			await prisma.user.deleteMany({ where: { email } });
		}
	},
);

test.skipIf(!database)(
	"concurrent issuance keeps at most five active refresh tokens",
	async () => {
		const { prisma } = await import("./lib/prisma");
		const { createRefreshToken } = await import(
			"./modules/auth/refresh-tokens"
		);
		const tokens = Array.from({ length: 8 }, () => crypto.randomUUID());
		const { id } = await prisma.user.create({
			data: {
				email: `${crypto.randomUUID()}@example.com`,
				name: "Test",
				sessions: {
					create: tokens.map((token) => ({
						token,
						expiresAt: new Date(Date.now() + 60000),
					})),
				},
			},
		});
		try {
			await Promise.all(tokens.map((token) => createRefreshToken(id, token)));
			expect(
				await prisma.refreshToken.count({
					where: { userId: id, revoked: false },
				}),
			).toBe(5);
		} finally {
			await prisma.user.delete({ where: { id } });
		}
	},
);

test("readiness checks the application database while liveness stays independent", async () => {
	const ready = await request("/health/ready");
	expect(ready.status).toBe(database ? 200 : 503);
	expect(await ready.json()).toEqual({
		status: database ? "ready" : "unavailable",
	});
	expect((await request("/health")).status).toBe(200);
});
test.skipIf(!database)(
	"shared counters admit only the configured number of concurrent requests",
	async () => {
		const { limitRequests } = await import("./lib/request-limit");
		const key = crypto.randomUUID();
		const results = await Promise.all(
			Array.from({ length: 10 }, () => limitRequests(key, 3, 60000)),
		);
		expect(results.filter((v) => v === undefined)).toHaveLength(3);
		const { prisma } = await import("./lib/prisma");
		await prisma.rateLimit.deleteMany({ where: { key: { startsWith: key } } });
	},
);

test("requests have unique server-generated IDs", async () => {
	const first = await request("/health");
	const second = await request("/auth/me");
	expect(first.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
	expect(second.headers.get("x-request-id")).toBeTruthy();
	expect(first.headers.get("x-request-id")).not.toBe(
		second.headers.get("x-request-id"),
	);
});

test("OTLP error records include service and correlation metadata", async () => {
	const { errorPayload } = await import("./lib/logger");
	const { resource, scopeLogs } = errorPayload("Request failed", {
		requestId: "sample",
	}).resourceLogs[0];
	expect(resource.attributes[0].value.stringValue).toBe("Test App");
	expect(scopeLogs[0].logRecords[0]).toMatchObject({
		severityNumber: 17,
		attributes: [{ key: "requestId", value: { stringValue: "sample" } }],
	});
});
