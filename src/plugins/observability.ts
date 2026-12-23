import { Elysia } from "elysia";
import { appLogger } from "../lib/logger";

export const observability = () => {
	const requests = new WeakMap<Request, { start: number; id: string }>();
	return new Elysia()
		.onRequest(({ request, set }) => {
			const id = crypto.randomUUID();
			requests.set(request, { start: performance.now(), id });
			set.headers["x-request-id"] = id;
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
				if (status >= 500) appLogger.error("Request failed", "HTTP", fields);
				else appLogger.log("Request completed", "HTTP", fields);
			},
		);
};
