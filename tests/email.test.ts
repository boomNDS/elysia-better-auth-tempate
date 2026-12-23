import { expect, test } from "bun:test";
import { request } from "./fixture";

test("anonymous callers cannot send email", async () => {
	expect(
		(
			await request("/email/send", {
				method: "POST",
				headers: {
					origin: "http://localhost",
					"content-type": "application/json",
				},
				body: JSON.stringify({ to: "test@example.com" }),
			})
		).status,
	).toBe(401);
});
