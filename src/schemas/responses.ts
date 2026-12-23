import { t } from "elysia";

export const errorSchema = t.Object({ code: t.String(), message: t.String() });
export const successSchema = t.Object({ success: t.Boolean() });
export const protectedErrors = { 401: errorSchema, 403: errorSchema };

const nullableText = t.Nullable(t.String());
const identity = { id: t.String(), email: t.String(), name: t.String() };
const profile = {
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
	sessions: t.Array(session),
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
export const userListSchema = t.Object({
	users: t.Array(
		t.Object({
			...profile,
			role: t.String(),
			banned: t.Boolean(),
			lastLoginAt: t.Nullable(t.Date()),
		}),
	),
	viewer: userSchema,
	page: t.Integer(),
	limit: t.Integer(),
});
