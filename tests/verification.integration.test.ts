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
			const verification = authService.options.emailVerification;
			let link = "";
			verification.sendOnSignUp = true;
			verification.sendVerificationEmail = async ({ url }) => {
				link = url;
			};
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
			const { createEmailVerificationToken } = await import("better-auth/api");
			const expired = await createEmailVerificationToken(
				authService.options.secret,
				email,
				undefined,
				-60,
			);
			const rejected = await request(`/auth/verify-email?token=${expired}`);
			expect(await rejected.json()).toMatchObject({ code: "TOKEN_EXPIRED" });
			const url = new URL(link);
			expect(url.searchParams.get("callbackURL")).toBe("/auth/email-verified");
			for (let i = 0; i < 2; i++) {
				const response = await request(url.pathname + url.search);
				expect(response.status).toBe(302);
				expect(response.headers.get("location")).toContain(
					"/auth/email-verified",
				);
			}
			expect((await post("/auth/login")).status).toBe(200);
		} finally {
			authService.options.emailVerification.sendOnSignUp = false;
			authService.options.emailVerification.sendVerificationEmail = undefined;
			options.requireEmailVerification = previous;
			await prisma.rateLimit.deleteMany({
				where: { key: { equals: "signup:unknown" } },
			});
			await prisma.user.deleteMany({ where: { email } });
		}
	},
);

test.skipIf(!database)(
	"recovery link opens the form, resets once and invalidates sessions",
	async () => {
		const { prisma } = await import("../src/lib/prisma");
		const { authService } = await import("../src/modules/auth/service");
		const options = authService.options.emailAndPassword;
		const original = options.sendResetPassword;
		const email = `${crypto.randomUUID()}@example.com`;
		const password = crypto.randomUUID();
		const post = (path: string, body: object) =>
			request(`/auth/${path}`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost",
				},
				body: JSON.stringify(body),
			});
		let url = "";
		try {
			options.sendResetPassword = async (data) => {
				url = data.url;
			};
			await authService.api.createUser({
				body: { email, password, name: "Test" },
			});
			expect((await post("login", { email, password })).status).toBe(200);
			expect((await post("forgot-password", { email })).status).toBe(200);
			const link = new URL(url);
			const redirect = await request(link.pathname + link.search);
			expect(redirect.status).toBe(302);
			const page = new URL(redirect.headers.get("location") ?? "");
			expect(page.pathname).toBe("/auth/reset-password");
			const form = await request(page.pathname + page.search);
			expect(form.headers.get("cache-control")).toBe("no-store");
			expect(await form.text()).toContain('type="password"');
			const body = {
				token: page.searchParams.get("token"),
				password: crypto.randomUUID(),
			};
			expect((await post("reset-password", body)).status).toBe(200);
			expect(await prisma.session.count({ where: { user: { email } } })).toBe(
				0,
			);
			expect((await post("reset-password", body)).status).toBe(400);
			expect((await post("login", { email, password })).status).toBe(401);
			expect(
				(await post("login", { email, password: body.password })).status,
			).toBe(200);
		} finally {
			options.sendResetPassword = original;
			await prisma.user.deleteMany({ where: { email } });
		}
	},
);
