import { expect, test } from "bun:test";
import { createApp, request } from "./fixture";

test("production docs and schema require authentication", async () => {
	const { appConfig } = await import("../src/config");
	const previous = appConfig.nodeEnv;
	try {
		appConfig.nodeEnv = "production";
		const production = createApp();
		for (const path of ["/docs", "/docs/json"]) {
			const response = await production.handle(
				new Request(`http://localhost${path}`),
			);
			expect(response.status).toBe(401);
		}
	} finally {
		appConfig.nodeEnv = previous;
	}
});

test("OpenAPI documents custom auth routes without the passthrough", async () => {
	const { paths } = (await (await request("/docs/json")).json()) as {
		paths: Record<string, unknown>;
	};
	expect(paths["/auth/login"]).toHaveProperty("post.responses.401");
	expect(paths["/health"]).toHaveProperty("get.responses.200");
	expect(paths["/admin/users"]).toHaveProperty("get.responses.403");
	expect(
		Object.keys(paths).filter((path) => path.startsWith("/auth/")),
	).toHaveLength(14);
	expect(paths["/auth/*"]).toBeUndefined();
});
