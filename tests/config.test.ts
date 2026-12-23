import { expect, test } from "bun:test";
import "./fixture";

test("production configuration validates origins, key format and limits", async () => {
	const { envSchema } = await import("../src/config/env");
	const valid = {
		NODE_ENV: "production",
		DATABASE_URL: "postgresql://localhost/test",
		JWT_SECRET: crypto.randomUUID(),
		APP_ENCRYPTION_KEY: "aa".repeat(32),
		CORS_ORIGINS: "https://example.com",
		AUTH_BASE_URL: "https://api.example.com",
	};
	expect(envSchema.safeParse(valid).success).toBe(true);
	for (const override of [
		{ WORKERS: "-1" },
		{ LOG_LEVEL: "other" },
		{ DB_POOL_MAX: "0" },
		{ CORS_ORIGINS: "bad" },
		{ ADMIN_ROLE: "user" },
		{ ADMIN_EMAILS: "abc" },
		{ OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "file:///tmp/test" },
		{ PORT: "65536" },
		{ SIGNUP_RATE_LIMIT_MAX: "0" },
		{ RATE_LIMIT_WINDOW_MS: "-10" },
		{ APP_ENCRYPTION_KEY: "z".repeat(64) },
		{ CORS_ORIGINS: "*" },
		{ AUTH_BASE_URL: "http://example.com" },
		{ EMAIL_VERIFICATION_ENFORCE: "true" },
	]) {
		expect(envSchema.safeParse({ ...valid, ...override }).success).toBe(false);
	}
});
