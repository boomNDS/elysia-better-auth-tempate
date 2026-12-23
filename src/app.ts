import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { APIError } from "better-auth/api";
import { Elysia } from "elysia";
import { logger } from "elysia-logger";
import { rateLimit } from "elysia-rate-limit";
import { appConfig } from "./config";
import { appLogger } from "./lib/logger";
import { adminRouter } from "./routes/admin.routes";
import { authRouter } from "./routes/auth.routes";
import { emailRouter } from "./routes/email.routes";
import { systemRouter } from "./routes/system.routes";
import { limitRequests } from "./services/request-limit";
import { apiError } from "./utils/api-error";
import { docsGuard } from "./utils/docs-guard";
import { securityHeaders } from "./utils/security";

const { corsOrigins, rateLimitMax, rateLimitWindowMs, logLevel } = appConfig;

export const createApp = () => {
	const app = new Elysia({ name: "elysia-better-auth-tempate" })
		.onError(({ error, code }) => {
			if (error instanceof Response) return error;
			if (error instanceof APIError && error.statusCode < 500)
				return apiError(
					error.statusCode,
					error.body?.code ?? "AUTH_ERROR",
					error.message,
				);
			if (code === "VALIDATION" && error.type === "response") {
				appLogger.error("Unexpected response shape", "Server");
				return apiError(500, "INTERNAL_ERROR", "Internal server error");
			}
			if (code === "VALIDATION" || code === "PARSE")
				return apiError(400, "INVALID_REQUEST", "Invalid request");
			if (code === "NOT_FOUND")
				return apiError(404, "NOT_FOUND", "Route not found");
			appLogger.error(String(error), "Server");
			return apiError(500, "INTERNAL_ERROR", "Internal server error");
		})
		.use(docsGuard())
		.use(
			openapi({
				path: "/docs",
				documentation: {
					info: {
						title: "Buddy API",
						description: "Starter Elysia service with OpenAPI documentation",
						version: "1.0.0",
					},
				},
			}),
		)
		.use(
			logger({
				context: "Buddy",
				level: logLevel,
				logDetails: false,
			}),
		)
		.use(
			cors({
				origin: corsOrigins.length === 1 ? corsOrigins[0] : corsOrigins,
				credentials: true,
			}),
		)
		.use(
			rateLimit({
				duration: rateLimitWindowMs,
				max: rateLimitMax,
				errorResponse: apiError(429, "RATE_LIMITED", "Too many requests"),
				countFailedRequest: false,
			}),
		)
		.onRequest(async ({ request, server, set, status }) => {
			if (request.method !== "POST") return;
			const path = new URL(request.url).pathname;
			if (!/^\/auth\/(signup|sign-up\/email)\/?$/.test(path)) return;
			const address = server?.requestIP(request)?.address ?? "unknown";
			const retry = await limitRequests(
				`signup:${address}`,
				appConfig.signupRateLimitMax,
				appConfig.signupRateLimitWindowMs,
			);
			if (retry) {
				set.headers["retry-after"] = String(retry);
				return status(429, {
					code: "RATE_LIMITED",
					message: "Too many requests",
				});
			}
		})
		.use(securityHeaders());

	return app
		.use(systemRouter)
		.use(authRouter)
		.use(emailRouter)
		.use(adminRouter);
};

export type App = ReturnType<typeof createApp>;
