import { expect, test } from "bun:test";
import { request } from "./fixture";

test("requests have unique server-generated IDs", async () => {
	const first = await request("/health");
	const second = await request("/auth/me");
	expect(first.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
	expect(second.headers.get("x-request-id")).toBeTruthy();
	expect(first.headers.get("x-request-id")).not.toBe(
		second.headers.get("x-request-id"),
	);
});

test("OTLP error records include service and correlation metadata", async () => {
	const { errorPayload } = await import("../src/lib/logger");
	const { resource, scopeLogs } = errorPayload("Request failed", {
		requestId: "sample",
	}).resourceLogs[0];
	expect(resource.attributes[0].value.stringValue).toBe("Test App");
	expect(scopeLogs[0].logRecords[0]).toMatchObject({
		severityNumber: 17,
		attributes: [{ key: "requestId", value: { stringValue: "sample" } }],
	});
});

test("server failures include a class and route template without private details", async () => {
	const { spyOn } = await import("bun:test");
	const { appLogger } = await import("../src/lib/logger");
	const { createApp } = await import("./fixture");
	const logged = Promise.withResolvers<void>();
	const log = spyOn(appLogger, "error").mockImplementation(() =>
		logged.resolve(),
	);
	try {
		const app = createApp().get("/failure/:id", () => {
			throw new TypeError("private-message");
		});
		const response = await app.handle(
			new Request("http://localhost/failure/private-id?token=private-token"),
		);
		expect(response.status).toBe(500);
		await logged.promise;
		expect(log).toHaveBeenCalledWith(
			"Request failed",
			"HTTP",
			expect.objectContaining({
				"exception.type": "TypeError",
				route: "/failure/:id",
				requestId: response.headers.get("x-request-id"),
				status: 500,
			}),
		);
		expect(JSON.stringify(log.mock.calls)).not.toContain("private-");
	} finally {
		log.mockRestore();
	}
});
