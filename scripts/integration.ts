import { randomBytes } from "node:crypto";
import { $ } from "bun";

let database = process.env.TEST_DATABASE_URL;
let container: string | undefined;
try {
	if (!database) {
		const password = randomBytes(24).toString("hex");
		container = (
			await $`docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=${password} postgres:17-alpine`.text()
		).trim();
		const port = (await $`docker port ${container} 5432/tcp`.text())
			.trim()
			.split(":")
			.pop();
		database = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
		for (let i = 0; i < 60; i++) {
			const check =
				await $`docker exec ${container} pg_isready -h 127.0.0.1 -U postgres`
					.quiet()
					.nothrow();
			if (check.exitCode === 0) break;
			if (i === 59) throw new Error("Test PostgreSQL did not start");
			await Bun.sleep(500);
		}
	}
	const env = {
		...process.env,
		DATABASE_URL: database,
		TEST_DATABASE_URL: database,
	};
	await $`bun run prisma:generate`.env(env);
	await $`bun run db:migrate`.env(env);
	await $`bun test`.env(env);
} finally {
	if (container) await $`docker stop -t 2 ${container}`.quiet();
}
