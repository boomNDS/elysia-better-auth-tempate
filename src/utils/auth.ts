import { Elysia } from "elysia";
import { appConfig } from "../config";
import { authService } from "../services/auth";
import { apiError } from "./api-error";

export type AuthSession = NonNullable<
	Awaited<ReturnType<typeof authService.api.getSession>>
>;

export const readSession = async (request: Request, admin = false) => {
	const session = await authService.api.getSession({
		headers: request.headers,
	});
	if (
		!session ||
		(appConfig.emailVerificationEnforce && !session.user.emailVerified)
	)
		throw apiError(401, "UNAUTHORIZED", "Unauthorized");
	if (admin && !isAdmin(session.user))
		throw apiError(403, "FORBIDDEN", "Forbidden");
	return session;
};

export const requireSession = (admin = false) =>
	new Elysia().derive({ as: "scoped" }, async ({ request }) => ({
		session: await readSession(request, admin),
	}));

export const requireAdmin = () => requireSession(true);

export const isAdmin = (user: AuthSession["user"] & { roles?: string[] }) => {
	const roles = user.roles ?? user.role;
	const hasRole = Array.isArray(roles)
		? roles.includes(appConfig.adminRole)
		: roles === appConfig.adminRole;
	return (
		hasRole ||
		(user.emailVerified && appConfig.adminEmails.includes(user.email))
	);
};
