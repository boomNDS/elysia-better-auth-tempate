import { env } from "./env";

const num = (val: string | undefined, fallback: number) => {
	const parsed = Number(val);
	return Number.isFinite(parsed) ? parsed : fallback;
};

export const appConfig = {
	appName: env.APP_NAME,
	errorEndpoint: env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT,
	encryptionKey: env.APP_ENCRYPTION_KEY,
	port: num(env.PORT, 3000),
	workers: num(env.WORKERS, 0),
	jwtSecret: env.secret,
	// Refresh token lifetime (default 30 days)
	refreshTtlMs: num(env.REFRESH_TOKEN_TTL_MS, 1000 * 60 * 60 * 24 * 30),
	accessTtl: env.JWT_EXPIRATION ?? "15m",
	trustedProxies: env.TRUSTED_PROXIES,
	corsOrigins: env.CORS_ORIGINS,
	rateLimitWindowMs: num(env.RATE_LIMIT_WINDOW_MS, 60_000),
	rateLimitMax: num(env.RATE_LIMIT_MAX, 100),
	logLevel: env.LOG_LEVEL,
	authBasePath: "/auth",
	authBaseUrl: env.AUTH_BASE_URL,
	resendApiKey: env.RESEND_API_KEY,
	emailFrom: env.EMAIL_FROM ?? `${env.APP_NAME} <no-reply@example.com>`,
	nodeEnv: env.NODE_ENV,
	dbPoolMax: num(env.DB_POOL_MAX, 5),
	dbConnectTimeoutMs: num(env.DB_CONNECT_TIMEOUT_MS, 3000),
	databaseUrl: env.DATABASE_URL,
	adminEmails: env.ADMIN_EMAILS,
	adminRole: env.ADMIN_ROLE,
	emailVerification: env.EMAIL_VERIFICATION || env.EMAIL_VERIFICATION_ENFORCE,
	emailVerificationEnforce: env.EMAIL_VERIFICATION_ENFORCE ?? false,
	signupMinPasswordLength: num(env.SIGNUP_MIN_PASSWORD_LENGTH, 8),
	signupPwnedChecks: env.SIGNUP_PWNED_CHECKS ?? false,
	signupRateLimitWindowMs: num(env.SIGNUP_RATE_LIMIT_WINDOW_MS, 60_000),
	signupRateLimitMax: num(env.SIGNUP_RATE_LIMIT_MAX, 5),
};
