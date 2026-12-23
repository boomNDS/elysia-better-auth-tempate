import { Elysia } from "elysia";
import { appConfig } from "../config";
import { readSession } from "./auth";

export const docsGuard = () => {
	if (appConfig.nodeEnv !== "production") return new Elysia();

	return new Elysia().onBeforeHandle(
		{ as: "global" },
		async ({ request, route }) => {
			if (route !== "/docs" && !route.startsWith("/docs/")) return;

			await readSession(request, "admin");
		},
	);
};
