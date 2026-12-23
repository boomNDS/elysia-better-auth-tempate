import { afterEach, expect, test } from "bun:test";
import { database, request } from "./fixture";

const { prisma } = await import("../src/lib/prisma");
const { authService } = await import("../src/modules/auth/service");
const ids: string[] = [];
afterEach(async () => {
	if (ids.length)
		await prisma.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
});
function post(path: string, body: object, cookie = "") {
	return request(`/auth/${path}`, {
		method: "POST",
		headers: {
			cookie,
			origin: "http://localhost",
			"content-type": "application/json",
		},
		body: JSON.stringify(body),
	});
}
function cookies(response: Response) {
	return response.headers
		.getSetCookie()
		.map((value) => value.split(";")[0])
		.join("; ");
}
async function account(role = "user") {
	const email = `${crypto.randomUUID()}@example.com`;
	const password = crypto.randomUUID();
	const { user } = await authService.api.createUser({
		body: {
			email,
			password,
			name: "Test",
			role,
			data: { emailVerified: true },
		},
	});
	ids.push(user.id);
	const login = await post("login", { email, password });
	expect(login.status).toBe(200);
	return { email, password, id: user.id, cookie: cookies(login), login };
}
const me = (cookie: string) => request("/auth/me", { headers: { cookie } });
test.skipIf(!database)(
	"role admins can ban and unban without restoring sessions",
	async () => {
		const admin = await account("admin");
		const user = await account();
		const body = { userId: user.id };
		expect(
			(await post("admin/ban-user", { userId: admin.id }, user.cookie)).status,
		).toBe(403);
		expect((await post("admin/ban-user", body, admin.cookie)).status).toBe(200);
		expect((await me(user.cookie)).status).toBe(401);
		expect(await prisma.refreshToken.count({ where: body })).toBe(0);
		const login = () =>
			post("login", { email: user.email, password: user.password });
		expect((await login()).status).toBe(403);
		expect((await post("admin/unban-user", body, admin.cookie)).status).toBe(
			200,
		);
		expect((await me(user.cookie)).status).toBe(401);
		expect((await login()).status).toBe(200);
	},
);

test.skipIf(!database)(
	"active bans block existing sessions until expiry",
	async () => {
		const { id, cookie } = await account();
		await prisma.user.update({ where: { id }, data: { banned: true } });
		expect((await me(cookie)).status).toBe(403);
		await prisma.user.update({
			where: { id },
			data: { banExpires: new Date(Date.now() - 1000) },
		});
		expect((await me(cookie)).status).toBe(200);
	},
);
