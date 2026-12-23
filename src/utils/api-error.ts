import { type Context, status } from "elysia";
export const apiError = (status: number, code: string, message: string) =>
	Response.json({ code, message }, { status });

export const rateLimitError = {
	code: "RATE_LIMITED",
	message: "Too many requests",
};
export function retryAfter(set: Context["set"], seconds: number) {
	set.headers["retry-after"] = String(seconds);
	return status(429, rateLimitError);
}
