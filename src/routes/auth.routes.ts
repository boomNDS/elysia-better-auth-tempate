import { Elysia } from "elysia";
import { appConfig } from "../config";
import {
	forgotPasswordSchema,
	loginSchema,
	refreshSchema,
	resetPasswordSchema,
	revokeRefreshSchema,
	signupSchema,
} from "../schemas/auth";
import { authService } from "../services/auth";
import {
	revokeAllRefreshTokens,
	revokeRefreshToken,
	rotateRefreshToken,
} from "../services/refresh-tokens";
import { issueTokens, signAccessToken } from "../services/tokens";
import { apiError } from "../utils/api-error";
import { requireSession } from "../utils/auth";
import { passwordAdvice } from "../utils/passwords";

export const authRouter = new Elysia({ name: "authRoutes" })
	// Better Auth router passthrough (handles /auth/*)
	.all("/auth/*", async ({ request }) => authService.handler(request), {
		parse: "none",
	})
	.post(
		"/auth/forgot-password",
		({ body, request }) =>
			authService.api.requestPasswordReset({
				body: { email: body.email },
				headers: request.headers,
			}),
		{
			body: forgotPasswordSchema,
			detail: {
				summary: "Request a password reset token (email sent if user exists)",
				tags: ["auth"],
			},
		},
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

			const responseHeaders: Record<string, string> = {};
			headers.forEach((value, key) => {
				responseHeaders[key] = value;
			});
			set.headers = responseHeaders;

			return {
				status: response.status,
				passwordRecommendations,
			};
		},
		{
			body: resetPasswordSchema,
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
					body,
					headers: request.headers,
					returnHeaders: true,
				});

			set.headers = Object.fromEntries(headers);
			return {
				...(await issueTokens(signInResult.user, signInResult.token)),
				user: signInResult.user,
			};
		},
		{
			body: loginSchema,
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
				body,
				headers: request.headers,
				returnHeaders: true,
			});

			if (!response.token)
				return {
					message: "Check your email to verify your account.",
					passwordRecommendations,
				};
			set.headers = Object.fromEntries(headers);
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
			detail: {
				summary: "Sign up with email/password and set default user role",
				tags: ["auth"],
			},
		},
	)
	.use(requireSession())
	.post(
		"/auth/refresh",
		async ({ body, session }) => {
			const rotated = await rotateRefreshToken(body.refreshToken, session);
			if (!rotated)
				return apiError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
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
			detail: {
				summary: "Exchange refresh token for new access/refresh pair",
				tags: ["auth"],
			},
		},
	)
	.post(
		"/auth/refresh/revoke",
		async ({ body, session }) => {
			const ok = await revokeRefreshToken(body.refreshToken, session);
			if (!ok)
				return apiError(404, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
			return { success: true };
		},
		{
			body: revokeRefreshSchema,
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

			return { sessions, viewer: session.user };
		},
		{
			detail: {
				summary: "List active sessions for current user",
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

			set.headers = Object.fromEntries(headers);

			return { success: true };
		},
		{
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

			set.headers = Object.fromEntries(headers);

			return { success: true };
		},
		{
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

			set.headers = Object.fromEntries(headers.entries());

			return { success: true };
		},
		{
			detail: {
				summary: "Revoke current session",
				tags: ["auth"],
			},
		},
	);
