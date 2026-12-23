import { readdirSync } from "node:fs";
import { prisma } from "../../lib/prisma";

const expected = readdirSync(
	new URL("../../../prisma/migrations/", import.meta.url),
	{ withFileTypes: true },
)
	.filter((entry) => entry.isDirectory() && /^\d+_/.test(entry.name))
	.map((entry) => entry.name);

type Migration = { migration_name: string; finished_at: Date | null };
export function migrationsReady(history: Migration[]) {
	const applied = new Set(history.map((row) => row.migration_name));
	return (
		expected.length > 0 &&
		history.every((row) => row.finished_at !== null) &&
		expected.every((name) => applied.has(name))
	);
}

export async function databaseReady() {
	const history = await prisma.$queryRaw<Migration[]>`
 SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`;
	if (!migrationsReady(history)) return false;
	// Check access to the actual tables as well as migration history.
	await prisma.$queryRaw`SELECT u.id,s.token,r."expiresAt" FROM "user" u, "session" s, rate_limit r LIMIT 0`;
	return true;
}
