import { Elysia, t } from "elysia";

export const systemRouter = new Elysia({ name: "systemRoutes" }).get(
	"/health",
	() => ({
		status: "ok" as const,
		uptimeMs: Math.round(process.uptime() * 1000),
	}),
	{
		response: {
			200: t.Object({
				status: t.Literal("ok"),
				uptimeMs: t.Integer({ minimum: 0 }),
			}),
		},
		detail: {
			summary: "Health check",
			tags: ["system"],
		},
	},
);
