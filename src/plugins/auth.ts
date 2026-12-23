import { Elysia } from "elysia";
import { appConfig } from "../config";
import { authService } from "../modules/auth/service";
import { apiError } from "../utils/api-error";

export type AuthSession = NonNullable<
	Awaited<ReturnType<typeof authService.api.getSession>>
>;

type Access = "session" | "admin";
export const readSession = async (request: Request, access: Access) => {
	const session = await authService.api.getSession({
		headers: request.headers,
	});
	if (
		!session ||
		(appConfig.emailVerificationEnforce && !session.user.emailVerified)
	)
		throw apiError(401, "UNAUTHORIZED", "Unauthorized");
	if (
		session.user.banned &&
		(!session.user.banExpires || session.user.banExpires.getTime() > Date.now())
	)
		throw apiError(403, "BANNED", "Account suspended");
	if (access === "admin" && !isAdmin(session.user))
		throw apiError(403, "FORBIDDEN", "Forbidden");
	return session;
};

export const requireAccess = (access: Access) =>
	new Elysia().resolve({ as: "scoped" }, async ({ request }) => ({
		session: await readSession(request, access),
	}));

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

export const protectedDocs: {
	detail: { security: Record<string, string[]>[] };
} = {
	detail: { security: [{ sessionCookie: [] }, { sessionBearer: [] }] },
};
