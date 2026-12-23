import { expect, test } from "bun:test";
import { request } from "./fixture";

test("Better Auth accepts the Prisma plugin schema", async () => {
	const response = await request("/auth/get-session");
	expect(response.status).toBe(200);
	expect(await response.json()).toBeNull();
});

test("anonymous callers cannot read the current user", async () => {
	expect((await request("/auth/me")).status).toBe(401);
});

test("auth responses keep separate cookies", async () => {
	const { Elysia } = await import("elysia");
	const { mergeAuthHeaders } = await import("../src/modules/auth/auth-headers");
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
