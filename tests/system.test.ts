import { expect, test } from "bun:test";
import { app, database, request } from "./fixture";

test("health endpoint responds", async () => {
	expect(await (await request("/health")).json()).toMatchObject({
		status: "ok",
	});
});

test("app factories do not schedule background cleanup", () => {
	expect(app.store).not.toHaveProperty("cron");
});

test("readiness checks the application database while liveness stays independent", async () => {
	const ready = await request("/health/ready");
	expect(ready.status).toBe(database ? 200 : 503);
	expect(await ready.json()).toEqual({
		status: database ? "ready" : "unavailable",
	});
	expect((await request("/health")).status).toBe(200);
});

test("readiness rejects missing or unfinished migrations", async () => {
	const { migrationsReady } = await import("../src/modules/system/readiness");
	const { readdirSync } = await import("node:fs");
	const rows = readdirSync("prisma/migrations")
		.filter((name) => /^\d+_/.test(name))
		.map((migration_name) => ({ migration_name, finished_at: new Date() }));
	expect(migrationsReady(rows)).toBe(true);
	expect(migrationsReady(rows.slice(1))).toBe(false);
	expect(
		migrationsReady([...rows, { migration_name: "future", finished_at: null }]),
	).toBe(false);
});
