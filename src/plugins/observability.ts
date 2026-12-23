import { Elysia } from "elysia";
import { appLogger } from "../lib/logger";

export const observability = () => {
	const requests = new WeakMap<
		Request,
		{ start: number; id: string; exception?: string }
	>();
	return new Elysia()
		.onRequest(({ request, set }) => {
			const id = crypto.randomUUID();
			requests.set(request, { start: performance.now(), id });
			set.headers["x-request-id"] = id;
		})
		.onError({ as: "global" }, ({ request, error, code }) => {
			const info = requests.get(request);
			if (!info) return;
			// Use class names only. Messages, stacks and user-controlled error names may contain secrets.
			info.exception =
				code === "VALIDATION"
					? "ValidationError"
					: error instanceof Error
						? error.constructor.name
						: "Error";
		})
		.onAfterResponse(
			{ as: "global" },
			({ request, route, set, responseValue }) => {
				const info = requests.get(request);
				if (!info) return;
				const status =
					responseValue instanceof Response
						? responseValue.status
						: Number(set.status ?? 200);
				const fields = {
					requestId: info.id,
					method: request.method,
					route: route || "unmatched",
					status,
					durationMs: Math.round(performance.now() - info.start),
				};
				if (status >= 500)
					appLogger.error("Request failed", "HTTP", {
						...fields,
						"exception.type":
							info.exception ??
							(route === "/health/ready"
								? "DatabaseUnavailable"
								: "HttpServerError"),
					});
				else appLogger.log("Request completed", "HTTP", fields);
			},
		);
};
