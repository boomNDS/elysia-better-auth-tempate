import { expect, test } from "bun:test";
import { database } from "./fixture";

test.skipIf(!database)(
	"concurrent issuance keeps at most five active refresh tokens",
	async () => {
		const { prisma } = await import("../src/lib/prisma");
		const { createRefreshToken } = await import(
			"../src/modules/auth/refresh-tokens"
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
