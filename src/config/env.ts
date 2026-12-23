import "dotenv/config";
import { z } from "zod";

const integer = (min = 1, max = 2147483647) =>
	z
		.string()
		.regex(/^\d+$/)
		.refine(
			(value) => Number(value) >= min && Number(value) <= max,
			`Expected an integer between ${min} and ${max}`,
		)
		.optional();

export const envSchema = z
	.object({
		NODE_ENV: z
			.enum(["development", "test", "production"])
			.default("development"),
		APP_ENCRYPTION_KEY: z
			.string()
			.regex(
				/^(?:[a-fA-F0-9]{64}|[A-Za-z0-9+/]{43}=)$/,
				"Expected a 32-byte base64 or hex key",
			),
		PORT: integer(1, 65535),
		WORKERS: integer(0, 1024),
		JWT_SECRET: z
			.string()
			.optional()
			.refine(
				(val) => !val || val.length >= 32,
				"JWT_SECRET must be at least 32 characters",
			),
		BETTER_AUTH_SECRET: z
			.string()
			.optional()
			.refine(
				(val) => !val || val.length >= 32,
				"BETTER_AUTH_SECRET must be at least 32 characters",
			),
		REFRESH_TOKEN_TTL_MS: integer(1, Number.MAX_SAFE_INTEGER),
		JWT_EXPIRATION: z
			.string()
			.regex(/^[1-9]\d*(s|m|h|d|w|y)$/)
			.optional(),
		CORS_ORIGINS: z
			.string()
			.default("*")
			.transform((v) => v.split(",").map((item) => item.trim()))
			.pipe(
				z.array(
					z.union([
						z.literal("*"),
						z
							.url({ protocol: /^https?$/ })
							.refine(
								(v) =>
									URL.canParse(v) &&
									new URL(v).origin === v &&
									!v.includes("*"),
							),
					]),
				),
			),
		RATE_LIMIT_WINDOW_MS: integer(),
		RATE_LIMIT_MAX: integer(),
		TRUSTED_PROXIES: z
			.string()
			.default("")
			.transform((value) =>
				value.trim() ? value.split(",").map((ip) => ip.trim()) : [],
			)
			.pipe(z.array(z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()]))),
		APP_NAME: z
			.string()
			.trim()
			.min(1)
			.max(80)
			.regex(/^[^<>\r\n]+$/)
			.default("Elysia Starter"),
		LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
		OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: z
			.url({ protocol: /^https?$/ })
			.or(z.literal(""))
			.optional(),
		AUTH_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
		RESEND_API_KEY: z.string().optional(),
		EMAIL_FROM: z
			.string()
			.refine(
				(value) =>
					!/[\r\n]/.test(value) &&
					z.email().safeParse(value.match(/<([^<>]+)>$/)?.[1] ?? value).success,
				"Invalid sender",
			)
			.optional(),
		ADMIN_EMAILS: z
			.string()
			.optional()
			.transform(
				(value) =>
					value
						?.split(",")
						.map((s) => s.trim().toLowerCase())
						.filter(Boolean) ?? [],
			)
			.pipe(z.array(z.email())),
		ADMIN_ROLE: z
			.string()
			.regex(/^[a-z][a-z0-9_-]*$/)
			.refine((v) => !["user", "constructor", "prototype"].includes(v))
			.default("admin"),
		EMAIL_VERIFICATION: z
			.enum(["true", "false"])
			.optional()
			.transform((v) => v === "true"),
		EMAIL_VERIFICATION_ENFORCE: z
			.enum(["true", "false"])
			.optional()
			.transform((v) => v === "true"),
		SIGNUP_MIN_PASSWORD_LENGTH: integer(8, 128),
		SIGNUP_PWNED_CHECKS: z
			.enum(["true", "false"])
			.optional()
			.transform((v) => v === "true"),
		SIGNUP_RATE_LIMIT_WINDOW_MS: integer(),
		SIGNUP_RATE_LIMIT_MAX: integer(),
		DB_POOL_MAX: integer(1, 1000),
		DB_CONNECT_TIMEOUT_MS: integer(1, 60000),
		DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
	})
	.refine(
		(data) => Boolean(data.JWT_SECRET || data.BETTER_AUTH_SECRET),
		"JWT_SECRET or BETTER_AUTH_SECRET is required",
	)
	.refine(
		(d) =>
			!(d.EMAIL_VERIFICATION || d.EMAIL_VERIFICATION_ENFORCE) ||
			Boolean(d.RESEND_API_KEY?.trim()),
		"Verification requires RESEND_API_KEY",
	)
	.superRefine((data, ctx) => {
		if (data.NODE_ENV !== "production") return;
		const issue = (message: string) =>
			ctx.addIssue({ code: "custom", message });
		if (!data.AUTH_BASE_URL?.startsWith("https://"))
			issue("Production requires an HTTPS AUTH_BASE_URL");
		if (data.CORS_ORIGINS.includes("*"))
			issue("Production requires explicit CORS origins");
		if (
			(data.JWT_SECRET || data.BETTER_AUTH_SECRET)?.startsWith("dev-secret-") ||
			data.APP_ENCRYPTION_KEY === "4QIsRUS3cxooA6rUAXiZXCbmyJSD5Kyv4c24FClS1bM="
		)
			issue("Replace example secrets before production");
	});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
	console.error("❌ Invalid environment configuration");
	console.error(parsed.error.format());
	process.exit(1);
}

const secret = parsed.data.JWT_SECRET || parsed.data.BETTER_AUTH_SECRET;
if (!secret) throw new Error("Missing auth secret");
export const env = { ...parsed.data, secret };
