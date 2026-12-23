import { expect, test } from "bun:test";
import { database, request } from "./fixture";

test.skipIf(!database)(
	"seed is idempotent and creates a working admin credential",
	async () => {
		const { seedAdmin } = await import("../prisma/seed");
		const { prisma } = await import("../src/lib/prisma");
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
