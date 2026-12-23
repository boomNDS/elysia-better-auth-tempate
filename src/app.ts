import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { APIError } from "better-auth/api";
import { getCookies } from "better-auth/cookies";
import { Elysia } from "elysia";
import { appConfig } from "./config";
import { clientAddress, clientHeader } from "./lib/client-address";
import { limitRequests } from "./lib/request-limit";
import { adminRouter } from "./modules/admin";
import { authRouter } from "./modules/auth";
import { authService } from "./modules/auth/service";
import { emailRouter } from "./modules/email";
import { systemRouter } from "./modules/system";
import { docsGuard } from "./plugins/docs-guard";
import { observability } from "./plugins/observability";
import { securityHeaders } from "./plugins/security";
import { apiError, retryAfter } from "./utils/api-error";

const { corsOrigins, rateLimitMax, rateLimitWindowMs } = appConfig;

export const createApp = () => {
	const app = new Elysia({ name: appConfig.appName })
		.use(observability())
		.onError(({ error, code }) => {
			if (error instanceof Response) return error;
			if (error instanceof APIError && error.statusCode < 500)
				return apiError(
					error.statusCode,
					error.body?.code ?? "AUTH_ERROR",
					error.message,
				);
			if (code === "VALIDATION" && error.type === "response") {
				return apiError(500, "INTERNAL_ERROR", "Internal server error");
			}
			if (code === "VALIDATION" || code === "PARSE")
				return apiError(400, "INVALID_REQUEST", "Invalid request");
			if (code === "NOT_FOUND")
				return apiError(404, "NOT_FOUND", "Route not found");

			return apiError(500, "INTERNAL_ERROR", "Internal server error");
		})
		.use(docsGuard())
		.use(
			openapi({
				path: "/docs",
				documentation: {
					components: {
						securitySchemes: {
							sessionCookie: {
								type: "apiKey",
								in: "cookie",
								name: getCookies(authService.options).sessionToken.name,
								description:
									"Sign in via POST /auth/login on this origin to set the browser cookie.",
							},
							sessionBearer: {
								type: "http",
								scheme: "bearer",
								description:
									"Paste the set-auth-token response header from POST /auth/login. The accessToken JWT is for external consumers.",
							},
						},
					},
					info: {
						title: appConfig.appName,
						description: "Starter Elysia service with OpenAPI documentation",
						version: "1.0.0",
					},
				},
			}),
		)
		.use(
			cors({
				origin: corsOrigins.length === 1 ? corsOrigins[0] : corsOrigins,
				credentials: true,
				exposeHeaders: ["x-request-id", "retry-after"],
			}),
		)
		.use(securityHeaders())
		.onRequest(async ({ request, server, set }) => {
			const path = new URL(request.url).pathname;
			if (
				request.method === "OPTIONS" ||
				path === "/health" ||
				path === "/health/ready"
			)
				return;
			const address =
				clientAddress(
					server?.requestIP(request)?.address,
					request.headers.get("x-forwarded-for"),
				) ?? "unknown";
			request.headers.delete(clientHeader);
			if (address !== "unknown") request.headers.set(clientHeader, address);
			// In-process requests have no socket. Network requests share the same database quota across workers.
			if (server) {
				const delay = await limitRequests(
					`global:${address}`,
					rateLimitMax,
					rateLimitWindowMs,
				);
				if (delay) return retryAfter(set, delay);
			}
			if (
				request.method !== "POST" ||
				!/^\/auth\/(signup|sign-up\/email)\/?$/.test(path)
			)
				return;
			const retry = await limitRequests(
				`signup:${address}`,
				appConfig.signupRateLimitMax,
				appConfig.signupRateLimitWindowMs,
			);
			if (retry) return retryAfter(set, retry);
		});

	return app
		.use(systemRouter)
		.use(authRouter)
		.use(emailRouter)
		.use(adminRouter);
};

export type App = ReturnType<typeof createApp>;
