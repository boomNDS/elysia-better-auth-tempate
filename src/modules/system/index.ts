import { Elysia, t } from "elysia";
import { databaseReady } from "./readiness";

export const systemRouter = new Elysia({ name: "systemRoutes" })
	.get(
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
	)
	.get(
		"/health/ready",
		async ({ status }) => {
			try {
				if (!(await databaseReady()))
					return status(503, { status: "unavailable" as const });
				return { status: "ready" as const };
			} catch {
				return status(503, { status: "unavailable" as const });
			}
		},
		{
			response: {
				200: t.Object({ status: t.Literal("ready") }),
				503: t.Object({ status: t.Literal("unavailable") }),
			},
			detail: { tags: ["system"], summary: "Check database readiness" },
		},
	);
