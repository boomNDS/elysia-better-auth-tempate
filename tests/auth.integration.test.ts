import { expect, test } from "bun:test";
import { database, request } from "./fixture";

test.skipIf(!database)("signup, login and authenticated session", async () => {
	const { prisma } = await import("../src/lib/prisma");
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
