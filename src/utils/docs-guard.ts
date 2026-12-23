import { Elysia } from "elysia";
import { appConfig } from "../config";
import { appLogger } from "../lib/logger";
import { authService } from "../services/auth";
import { isAdmin } from "./auth";

export const docsGuard = () => {
	if (appConfig.nodeEnv !== "production") return new Elysia();

	return new Elysia().onBeforeHandle(
		{ as: "global" },
		async ({ request, route }) => {
			if (route !== "/docs" && !route.startsWith("/docs/")) return;

			const session = await authService.api.getSession({
				headers: request.headers,
			});

			if (!session) return new Response("Unauthorized", { status: 401 });

			if (!isAdmin(session.user)) {
				appLogger.warn(
					`Docs access denied for ${session.user.email}`,
					"DocsGuard",
				);
				return new Response("Forbidden", { status: 403 });
			}
		},
	);
};
