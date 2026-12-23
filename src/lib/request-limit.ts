import { prisma } from "./prisma";

// A single row per identity. PostgreSQL serializes conflicting updates across workers.
export async function limitRequests(
	key: string,
	max: number,
	windowMs: number,
	now = Date.now(),
) {
	const expiresAt = new Date((Math.floor(now / windowMs) + 1) * windowMs);
	const [row] = await prisma.$queryRaw<{ count: number; expiresAt: Date }[]>`
 INSERT INTO rate_limit ("key", "count", "expiresAt") VALUES (${key},1,${expiresAt})
 ON CONFLICT ("key") DO UPDATE SET
 "count"=CASE WHEN rate_limit."expiresAt" <= ${new Date(now)} THEN 1
 ELSE LEAST(rate_limit."count"::bigint + 1, 2147483647) END,
 "expiresAt"=GREATEST(rate_limit."expiresAt",EXCLUDED."expiresAt")
 RETURNING "count","expiresAt"`;
	if (row.count > max) return Math.ceil((row.expiresAt.getTime() - now) / 1000);
}
