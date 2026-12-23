import { Elysia } from "elysia";
import { appConfig } from "../config";
import { authService } from "../services/auth";

export type AuthSession = NonNullable<
	Awaited<ReturnType<typeof authService.api.getSession>>
>;

export const requireSession = () =>
	new Elysia().derive<{ session: AuthSession }, "scoped">(
		{ as: "scoped" },
		async ({ request }) => {
			const session = await authService.api.getSession({
				headers: request.headers,
			});

			if (!session) {
				throw new Response("Unauthorized", { status: 401 });
			}

			return { session };
		},
	);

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

export const requireAdmin = () =>
	requireSession().derive<{ session: AuthSession }, "scoped">(
		{ as: "scoped" },
		(ctx) => {
			const { session } = ctx;
			if (!isAdmin(session.user)) {
				throw new Response("Forbidden", { status: 403 });
			}

			return { session };
		},
	);
