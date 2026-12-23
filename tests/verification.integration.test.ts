import { expect, test } from "bun:test";
import { database, request } from "./fixture";

test.skipIf(!database)(
	"verification blocks sessions and token issuance until verified",
	async () => {
		const { prisma } = await import("../src/lib/prisma");
		const { authService } = await import("../src/modules/auth/service");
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
