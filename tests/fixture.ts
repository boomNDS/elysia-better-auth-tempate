export const database = process.env.TEST_DATABASE_URL;
Object.assign(process.env, {
	NODE_ENV: "test",
	LOG_LEVEL: "warn",
	APP_NAME: "Test App",
	CORS_ORIGINS: "http://localhost",
	ADMIN_EMAILS: "",
	ADMIN_ROLE: "admin",
	DATABASE_URL: database ?? "postgresql://localhost:1/unused",
	APP_ENCRYPTION_KEY: "ab".repeat(32),
	JWT_SECRET: "test-only-static-key-for-persisted-jwks-123456789",
	AUTH_BASE_URL: "http://localhost",
	EMAIL_VERIFICATION: "false",
	EMAIL_VERIFICATION_ENFORCE: "false",
	SIGNUP_RATE_LIMIT_MAX: "5",
	SIGNUP_RATE_LIMIT_WINDOW_MS: "60000",
	SIGNUP_MIN_PASSWORD_LENGTH: "8",
	EMAIL_FROM: "test@example.test",
	SIGNUP_PWNED_CHECKS: "false",
	RESEND_API_KEY: "",
});
process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT = "";
export const { createApp } = await import("../src/app");
export const app = createApp();
export const request = (path: string, init?: RequestInit) =>
	app.handle(new Request(`http://localhost${path}`, init));
