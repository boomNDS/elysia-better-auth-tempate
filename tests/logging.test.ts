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
