import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { $ } from "bun";

if (!(await Bun.file(".env").exists())) {
	const secret = () => randomBytes(32).toString("hex");
	const password = secret();
	const port = process.env.DB_PORT ?? "5432";
	if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
		throw new Error("Invalid DB_PORT");
	const settings = {
		JWT_SECRET: secret(),
		APP_ENCRYPTION_KEY: secret(),
		POSTGRES_PASSWORD: password,
		DB_PORT: port,
		DATABASE_URL: `postgresql://elysia:${password}@127.0.0.1:${port}/elysia`,
	};
	let contents = await Bun.file(".env.example").text();
	for (const [key, value] of Object.entries(settings)) {
		contents = contents.replace(
			new RegExp(`^${key}=.*$`, "m"),
			() => `${key}=${value}`,
		);
	}
	await writeFile(".env", contents, { mode: 0o600, flag: "wx" });
	Object.assign(process.env, settings);
	console.log("Created .env with unique local secrets.");
}

const { DATABASE_URL, POSTGRES_PASSWORD, DB_PORT = "5432" } = process.env;
if (
	!DATABASE_URL ||
	!POSTGRES_PASSWORD ||
	!/^[A-Za-z0-9._~-]+$/.test(POSTGRES_PASSWORD)
)
	throw new Error(
		"Local setup needs DATABASE_URL and a URL-safe POSTGRES_PASSWORD. Existing .env files are preserved.",
	);
const target = new URL(DATABASE_URL);
if (
	!["localhost", "127.0.0.1"].includes(target.hostname) ||
	target.pathname !== "/elysia" ||
	target.username !== "elysia" ||
	target.password !== POSTGRES_PASSWORD ||
	(target.port || "5432") !== DB_PORT ||
	target.search
) {
	throw new Error(
		"Setup only migrates the local Compose database. For another database run prisma:generate and db:migrate explicitly.",
	);
}
await $`bun install --frozen-lockfile`;
await $`docker compose up -d --wait db`;
await $`bun run prisma:generate`;
await $`bun run db:migrate`;
console.log("Ready. Run bun run dev to start the API.");
