import { expect, test } from "bun:test";
import { app } from "./fixture";

test("Eden infers health data and protected route errors", async () => {
	const { treaty } = await import("@elysiajs/eden");
	const client = treaty(app);
	const health = await client.health.get();
	if (health.error) throw new Error("Health check failed");
	const status: "ok" = health.data.status;
	const uptime: number = health.data.uptimeMs;
	expect(status).toBe("ok");
	expect(uptime).toBeGreaterThanOrEqual(0);
	const me = await client.auth.me.get();
	if (me.error?.status !== 401)
		throw new Error("Expected unauthorized session");
	const code: string = me.error.value.code;
	expect(code).toBe("UNAUTHORIZED");
	const list = await client.admin.users.get({ query: { page: 1, limit: 10 } });
	expect(list.status).toBe(401);
});
