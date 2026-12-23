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

test.skipIf(!database)(
	"password changes verify credentials and can replace all sessions",
	async () => {
		const { email, password, cookie, id } = await account();
		const other = cookies(await post("login", { email, password }));
		const body = {
			currentPassword: password,
			newPassword: crypto.randomUUID(),
			revokeOtherSessions: true,
		};
		expect((await post("change-password", body)).status).toBe(401);
		expect(
			(
				await post(
					"change-password",
					{ ...body, currentPassword: "incorrect" },
					cookie,
				)
			).status,
		).toBe(400);
		const changed = await post("change-password", body, cookie);
		expect(changed.status).toBe(200);
		expect((await me(cookies(changed))).status).toBe(200);
		expect((await me(other)).status).toBe(401);
		expect(await prisma.refreshToken.count({ where: { userId: id } })).toBe(0);
		expect((await post("login", { email, password })).status).toBe(401);
		expect(
			(await post("login", { email, password: body.newPassword })).status,
		).toBe(200);
	},
);

test.skipIf(!database)(
	"change email requires delivery and proof of the new address",
	async () => {
		const { email, id, cookie } = await account();
		const newEmail = `${crypto.randomUUID()}@example.com`;
		const options = authService.options.emailVerification;
		const change = () => post("change-email", { newEmail }, cookie);
		expect((await change()).status).toBe(503);
		let link = "";
		try {
			options.sendVerificationEmail = async ({ user, url }) => {
				expect(user.email).toBe(newEmail);
				link = url;
			};
			expect((await change()).status).toBe(200);
			const read = () => prisma.user.findUniqueOrThrow({ where: { id } });
			expect((await read()).email).toBe(email);
			const url = new URL(link);
			expect((await request(url.pathname + url.search)).status).toBe(302);
			expect(await read()).toMatchObject({
				email: newEmail,
				emailVerified: true,
			});
		} finally {
			options.sendVerificationEmail = undefined;
		}
	},
);

test.skipIf(!database)(
	"revoke one device by ID within the current account",
	async () => {
		const { cookie, email, password } = await account();
		const second = cookies(await post("login", { email, password }));
		const stranger = await account();
		const { sessions } = (await (
			await request("/auth/sessions", { headers: { cookie } })
		).json()) as { sessions: { id: string }[] };
		expect(sessions).toHaveLength(2);
		for (const device of sessions) expect(device).not.toHaveProperty("token");
		const { session } = (await (await me(second)).json()) as {
			session: { session: { id: string } };
		};
		const sessionId = session.session.id;
		const revoke = (cookie: string) =>
			request(`/auth/sessions/${sessionId}`, {
				method: "DELETE",
				headers: { cookie },
			});
		expect((await revoke(stranger.cookie)).status).toBe(404);
		expect((await me(second)).status).toBe(200);
		expect((await revoke(cookie)).status).toBe(200);
		expect((await me(second)).status).toBe(401);
		expect((await me(cookie)).status).toBe(200);
		expect(await prisma.refreshToken.count({ where: { sessionId } })).toBe(0);
	},
);

test.skipIf(!database)(
	"the documented bearer credential authenticates a protected request",
	async () => {
		const { login } = await account();
		const token = login.headers.get("set-auth-token");
		expect(token).toBeTruthy();
		const response = await request("/auth/me", {
			headers: { authorization: `Bearer ${token}` },
		});
		expect(response.status).toBe(200);
	},
);
