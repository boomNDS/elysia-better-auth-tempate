import type { Context } from "elysia";

export function mergeAuthHeaders(
	target: Context["set"]["headers"],
	headers: Headers,
) {
	for (const [key, value] of headers) {
		if (key !== "set-cookie") target[key] = value;
	}
	const cookies = headers.getSetCookie();
	if (cookies.length) {
		const existing = target["set-cookie"];
		target["set-cookie"] = existing
			? [...[existing].flat(), ...cookies]
			: cookies;
	}
}
