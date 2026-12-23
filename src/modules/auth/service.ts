import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { admin } from "better-auth/plugins/admin";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { bearer } from "better-auth/plugins/bearer";
import { jwt as jwtPlugin } from "better-auth/plugins/jwt";

import { appConfig } from "../../config";
import { clientHeader } from "../../lib/client-address";
import { prisma } from "../../lib/prisma";
import {
	sendResetPasswordEmailLink,
	sendVerificationEmailLink,
} from "../email/service";

export const authService = betterAuth({
	appName: appConfig.appName,
	basePath: appConfig.authBasePath,
	baseURL: appConfig.authBaseUrl,
	secret: appConfig.jwtSecret,
	emailAndPassword: {
		enabled: true,
		password: {
			hash: hashPassword,
			verify: async ({ hash, password }) => {
				if (!hash.startsWith("$2")) return verifyPassword({ hash, password });
				// Never activate the publicly known password from the legacy seed.
				if (password === "changeme123") return false;
				return Bun.password.verify(password, hash);
			},
		},
		minPasswordLength: appConfig.signupMinPasswordLength,
		requireEmailVerification: appConfig.emailVerificationEnforce,
		resetPasswordTokenExpiresIn: 60 * 30, // 30 minutes
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: async ({ user, url, token }) => {
			const link = new URL(url);
			if (!link.searchParams.get("callbackURL"))
				link.searchParams.set("callbackURL", "/auth/reset-password");
			await sendResetPasswordEmailLink(user.email, link.href, token, user.name);
		},
	},
	user: {
		changeEmail: { enabled: true, updateEmailWithoutVerification: false },
	},
	emailVerification: {
		sendOnSignUp: appConfig.emailVerification,
		sendOnSignIn: appConfig.emailVerification,
		autoSignInAfterVerification: false,
		sendVerificationEmail:
			appConfig.emailVerification || appConfig.resendApiKey
				? async ({ user, url }) => {
						const link = new URL(url);
						if (link.searchParams.get("callbackURL") === "/")
							link.searchParams.set("callbackURL", "/auth/email-verified");
						await sendVerificationEmailLink(
							user.email,
							link.href,
							user.name ?? user.email,
						);
					}
				: undefined,
	},
	advanced: {
		ipAddress: { ipAddressHeaders: [clientHeader] },
		cookiePrefix: "elysia",
		cookies: {
			session_token: {
				name: "elysia_session",
				attributes: {
					httpOnly: true,
					secure: appConfig.nodeEnv === "production",
					sameSite: "lax",
					path: "/",
				},
			},
		},
	},
	database: prismaAdapter(prisma, {
		provider: "postgresql",
		transaction: true,
		debugLogs: false,
	}),
	plugins: [
		jwtPlugin({
			jwt: {
				expirationTime: appConfig.accessTtl,
				issuer: "elysia-auth",
			},
		}),
		bearer({ requireSignature: false }),
		admin({
			adminRoles: appConfig.adminRole,
			roles: { user: userAc, [appConfig.adminRole]: adminAc },
		}),
	],
});
