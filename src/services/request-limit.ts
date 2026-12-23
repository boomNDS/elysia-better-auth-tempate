import { prisma } from "../lib/prisma";
import { apiError } from "../utils/api-error";

// Use PostgreSQL so workers share one counter per fixed window.
export const limitRequests = async (
	key: string,
	max: number,
	windowMs: number,
) => {
	const now = Date.now();
	const bucket = Math.floor(now / windowMs);
	const { count } = await prisma.rateLimit.upsert({
		where: { key: `${key}:${bucket}` },
		create: {
			key: `${key}:${bucket}`,
			count: 1,
			lastRequest: Math.floor(now / 1000),
		},
		update: { count: { increment: 1 } },
		select: { count: true },
	});
	if (count <= max) return;
	const response = apiError(429, "RATE_LIMITED", "Too many requests");
	response.headers.set(
		"Retry-After",
		String(Math.ceil(((bucket + 1) * windowMs - now) / 1000)),
	);
	return response;
};
