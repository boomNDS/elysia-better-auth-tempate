import { t } from "elysia";
import { appConfig } from "../../config";

export const loginSchema = t.Object({
	email: t.String({ format: "email" }),
	password: t.String({ minLength: 6 }),
});

export const refreshSchema = t.Object({
	refreshToken: t.String({ minLength: 10 }),
});

export const revokeRefreshSchema = refreshSchema;

export const signupSchema = t.Object({
	email: t.String({ format: "email" }),
	password: t.String({ minLength: appConfig.signupMinPasswordLength }),
	name: t.String({ minLength: 1 }),
});

export const forgotPasswordSchema = t.Object({
	email: t.String({ format: "email" }),
});

export const resetPasswordSchema = t.Object({
	token: t.String({ minLength: 10 }),
	password: t.String({ minLength: appConfig.signupMinPasswordLength }),
});

const nullableText = t.Nullable(t.String());
const identity = { id: t.String(), email: t.String(), name: t.String() };
export const profile = {
	...identity,
	emailVerified: t.Boolean(),
	createdAt: t.Date(),
};
export const userSchema = t.Object({
	...profile,
	updatedAt: t.Date(),
	image: t.Optional(nullableText),
	role: t.Optional(nullableText),
	banned: t.Optional(t.Nullable(t.Boolean())),
	banReason: t.Optional(nullableText),
	banExpires: t.Optional(t.Nullable(t.Date())),
});
const session = t.Object({
	id: t.String(),
	userId: t.String(),
	token: t.String(),
	createdAt: t.Date(),
	updatedAt: t.Date(),
	expiresAt: t.Date(),
	ipAddress: t.Optional(nullableText),
	userAgent: t.Optional(nullableText),
	impersonatedBy: t.Optional(nullableText),
});
export const currentSessionSchema = t.Object({
	session: t.Object({ session, user: userSchema }),
});
export const sessionsSchema = t.Object({
	sessions: t.Array(t.Omit(session, ["token"])),
	viewer: userSchema,
});
const tokens = { accessToken: t.String(), refreshToken: t.String() };
export const refreshResult = t.Object({ ...tokens, user: t.Object(identity) });
export const loginResult = t.Object({ ...tokens, user: userSchema });
const advice = { passwordRecommendations: t.Array(t.String()) };
const signupMessage = { message: t.String(), ...advice };
export const signupResult = t.Union([
	t.Object({
		...tokens,
		...signupMessage,
		token: t.String(),
		user: userSchema,
	}),
	t.Object(signupMessage),
]);
export const resetResult = t.Object({ status: t.Boolean(), ...advice });
export const forgotResult = t.Object({
	status: t.Boolean(),
	message: t.String(),
});

export const changePasswordSchema = t.Object({
	currentPassword: t.String({ minLength: 1, maxLength: 128 }),
	newPassword: t.String({
		minLength: appConfig.signupMinPasswordLength,
		maxLength: 128,
	}),
	revokeOtherSessions: t.Optional(t.Boolean()),
});
export const changeEmailSchema = t.Object({
	newEmail: t.String({ format: "email" }),
	callbackURL: t.Optional(t.String()),
});
export const changePasswordResult = t.Object({
	token: nullableText,
	user: userSchema,
});
export const changeEmailResult = t.Object({ status: t.Boolean() });
