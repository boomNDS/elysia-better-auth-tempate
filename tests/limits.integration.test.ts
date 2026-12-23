import { expect, test } from "bun:test";
import { database, request } from "./fixture";

test.skipIf(!database)("signup paths share the same limit", async () => {
	const { prisma } = await import("../src/lib/prisma");
	const { appConfig } = await import("../src/config");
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
			where: { key: { equals: "signup:unknown" } },
		});
	}
});

test.skipIf(!database)(
	"shared counters admit only the configured number of concurrent requests",
	async () => {
		const { limitRequests } = await import("../src/lib/request-limit");
		const key = crypto.randomUUID();
		const results = await Promise.all(
			Array.from({ length: 10 }, () => limitRequests(key, 3, 60000)),
		);
		expect(results.filter((v) => v === undefined)).toHaveLength(3);
		const { prisma } = await import("../src/lib/prisma");
		await prisma.rateLimit.deleteMany({ where: { key: { startsWith: key } } });
	},
);

test.skipIf(!database)(
	"a counter resets in place at the window boundary",
	async () => {
		const { limitRequests } = await import("../src/lib/request-limit");
		const { prisma } = await import("../src/lib/prisma");
		const key = crypto.randomUUID();
		try {
			expect(await limitRequests(key, 1, 1000, 1001)).toBeUndefined();
			expect(await limitRequests(key, 1, 1000, 1999)).toBe(1);
			expect(await limitRequests(key, 1, 1000, 2000)).toBeUndefined();
			expect(
				await prisma.rateLimit.count({ where: { key: { startsWith: key } } }),
			).toBe(1);
		} finally {
			await prisma.rateLimit.deleteMany({ where: { key } });
		}
	},
);
