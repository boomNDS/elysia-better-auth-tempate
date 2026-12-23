import { Elysia } from "elysia";
import { appConfig } from "../../config";
import { prisma } from "../../lib/prisma";
import { protectedDocs, requireAccess } from "../../plugins/auth";
import {
	errorSchema,
	protectedErrors,
	successSchema,
} from "../../schemas/responses";
import { mergeAuthHeaders } from "./auth-headers";
import {
	changeEmailResult,
	changeEmailSchema,
	changePasswordResult,
	changePasswordSchema,
	currentSessionSchema,
	forgotPasswordSchema,
	forgotResult,
	loginResult,
	loginSchema,
	refreshResult,
	refreshSchema,
	resetPasswordSchema,
	resetResult,
	revokeRefreshSchema,
	sessionsSchema,
	signupResult,
	signupSchema,
} from "./model";
import { passwordAdvice } from "./passwords";
import {
	revokeAllRefreshTokens,
	revokeRefreshToken,
	rotateRefreshToken,
} from "./refresh-tokens";
import { resetPage } from "./reset-page";
import { authService } from "./service";
import { issueTokens, signAccessToken } from "./tokens";

// Keep Better Auth's HTTP origin checks, rate limits and cookie handling.
function accountRequest(request: Request, body: object) {
	const headers = new Headers(request.headers);
	headers.delete("content-length");
	headers.set("content-type", "application/json");
	return authService.handler(
		new Request(request.url, {
			method: "POST",
			headers,
			body: JSON.stringify(body),
		}),
	);
}

export const authRouter = new Elysia({ name: "authRoutes" })
	// Better Auth router passthrough (handles /auth/*)
	.all("/auth/*", async ({ request }) => authService.handler(request), {
		parse: "none",
		detail: { hide: true },
	})
	.post(
		"/auth/forgot-password",
		({ body, request }) =>
			authService.api.requestPasswordReset({
				body: { email: body.email, redirectTo: "/auth/reset-password" },
				headers: request.headers,
			}),
		{
			body: forgotPasswordSchema,
			response: { 200: forgotResult, 400: errorSchema },
			detail: {
				summary: "Request a password reset token (email sent if user exists)",
				tags: ["auth"],
			},
		},
	)
	.get("/auth/reset-password", resetPage, { detail: { hide: true } })
	.get(
		"/auth/email-verified",
		({ query, status }) =>
			query.error
				? status(400, "Verification failed. Request a new email.")
				: "Email verified. You can now sign in.",
		{ detail: { hide: true } },
	)
	.post(
		"/auth/reset-password",
		async ({ body, request, set }) => {
			const passwordRecommendations = await passwordAdvice(
				body.password,
				appConfig.signupPwnedChecks,
			);
			const { response, headers } = await authService.api.resetPassword({
				body: {
					token: body.token,
					newPassword: body.password,
				},
				headers: request.headers,
				returnHeaders: true,
			});

			mergeAuthHeaders(set.headers, headers);
			return {
				status: response.status,
				passwordRecommendations,
			};
		},
		{
			body: resetPasswordSchema,
			response: { 200: resetResult, 400: errorSchema },
			detail: {
				summary: "Reset password with a valid reset token",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/login",
		async ({ body, request, set }) => {
			const { response: signInResult, headers } =
				await authService.api.signInEmail({
					body: { ...body, callbackURL: "/auth/email-verified" },
					headers: request.headers,
					returnHeaders: true,
				});

			mergeAuthHeaders(set.headers, headers);
			return {
				...(await issueTokens(signInResult.user, signInResult.token)),
				user: signInResult.user,
			};
		},
		{
			body: loginSchema,
			response: { 200: loginResult, 400: errorSchema, ...protectedErrors },
			detail: {
				summary:
					"Sign in with email/password (Better Auth) and issue refresh token",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/signup",
		async ({ body, request, set }) => {
			const passwordRecommendations = await passwordAdvice(
				body.password,
				appConfig.signupPwnedChecks,
			);
			const { response, headers } = await authService.api.signUpEmail({
				body: { ...body, callbackURL: "/auth/email-verified" },
				headers: request.headers,
				returnHeaders: true,
			});

			mergeAuthHeaders(set.headers, headers);
			if (!response.token)
				return {
					message: "Check your email to verify your account.",
					passwordRecommendations,
				};
			return {
				...response,
				...(await issueTokens(response.user, response.token)),
				passwordRecommendations,
				message: appConfig.emailVerification
					? "Verification email sent. Please verify before signing in."
					: "Signup successful.",
			};
		},
		{
			body: signupSchema,
			response: {
				200: signupResult,
				400: errorSchema,
				422: errorSchema,
				429: errorSchema,
			},
			detail: {
				summary: "Sign up with email/password and set default user role",
				tags: ["auth"],
			},
		},
	)
	.use(requireAccess("session"))
	.guard(protectedDocs)
	.post(
		"/auth/change-password",
		({ request, body }) => accountRequest(request, body),
		{
			body: changePasswordSchema,
			response: {
				200: changePasswordResult,
				400: errorSchema,
				...protectedErrors,
			},
			detail: {
				summary: "Change password and optionally replace all sessions",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/change-email",
		({ request, body, status }) => {
			if (!authService.options.emailVerification.sendVerificationEmail)
				return status(503, {
					code: "EMAIL_UNAVAILABLE",
					message: "Email delivery is not configured",
				});
			return accountRequest(request, {
				newEmail: body.newEmail,
				callbackURL: body.callbackURL ?? "/auth/email-verified",
			});
		},
		{
			body: changeEmailSchema,
			response: {
				200: changeEmailResult,
				400: errorSchema,
				503: errorSchema,
				...protectedErrors,
			},
			detail: {
				summary: "Verify a new email address before changing it",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/refresh",
		async ({ body, session, status }) => {
			const rotated = await rotateRefreshToken(body.refreshToken, session);
			if (!rotated)
				return status(401, {
					code: "INVALID_REFRESH_TOKEN",
					message: "Invalid refresh token",
				});
			const { user } = session;
			const accessToken = await signAccessToken(user.id, user.email);

			return {
				accessToken,
				refreshToken: rotated,
				user: {
					id: user.id,
					email: user.email,
					name: user.name,
				},
			};
		},
		{
			body: refreshSchema,
			response: { 200: refreshResult, 400: errorSchema, ...protectedErrors },
			detail: {
				summary: "Exchange refresh token for new access/refresh pair",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/refresh/revoke",
		async ({ body, session, status }) => {
			const ok = await revokeRefreshToken(body.refreshToken, session);
			if (!ok)
				return status(404, {
					code: "INVALID_REFRESH_TOKEN",
					message: "Invalid refresh token",
				});
			return { success: true };
		},
		{
			body: revokeRefreshSchema,
			response: {
				200: successSchema,
				400: errorSchema,
				...protectedErrors,
				404: errorSchema,
			},
			detail: {
				summary: "Revoke a specific refresh token",
				tags: ["auth"],
			},
		},
	)
	.get(
		"/auth/me",
		({ session }) => {
			return { session };
		},
		{
			response: { 200: currentSessionSchema, ...protectedErrors },
			detail: {
				summary: "Inspect current Better Auth session",
				tags: ["auth"],
			},
		},
	)
	.get(
		"/auth/sessions",
		async ({ session, request }) => {
			const sessions = await authService.api.listSessions({
				headers: request.headers,
			});

			return {
				sessions: sessions.map(({ token: _, ...device }) => device),
				viewer: session.user,
			};
		},
		{
			response: { 200: sessionsSchema, ...protectedErrors },
			detail: {
				summary: "List active sessions for current user",
				tags: ["auth"],
			},
		},
	)
	.delete(
		"/auth/sessions/:id",
		async ({ session, params, status }) => {
			const { count } = await prisma.session.deleteMany({
				where: { id: params.id, userId: session.user.id },
			});
			if (!count)
				return status(404, {
					code: "SESSION_NOT_FOUND",
					message: "Session not found",
				});
			return { success: true };
		},
		{
			response: { 200: successSchema, 404: errorSchema, ...protectedErrors },
			detail: {
				summary: "Revoke one of your device sessions by ID",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/logout",
		async ({ request, set }) => {
			const { headers } = await authService.api.signOut({
				headers: request.headers,
				returnHeaders: true,
			});

			mergeAuthHeaders(set.headers, headers);

			return { success: true };
		},
		{
			response: { 200: successSchema, ...protectedErrors },
			detail: {
				summary: "Sign out the current session",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/logout-all",
		async ({ session, request, set }) => {
			await revokeAllRefreshTokens(session.user.id);

			const { headers } = await authService.api.revokeSessions({
				headers: request.headers,
				returnHeaders: true,
			});

			mergeAuthHeaders(set.headers, headers);

			return { success: true };
		},
		{
			response: { 200: successSchema, ...protectedErrors },
			detail: {
				summary: "Revoke all sessions and refresh tokens",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/session/revoke",
		async ({ request, set, session }) => {
			const { headers } = await authService.api.revokeSession({
				headers: request.headers,
				body: { token: session.session.token },
				returnHeaders: true,
			});

			mergeAuthHeaders(set.headers, headers);

			return { success: true };
		},
		{
			response: { 200: successSchema, ...protectedErrors },
			detail: {
				summary: "Revoke current session",
				tags: ["auth"],
			},
		},
	);
