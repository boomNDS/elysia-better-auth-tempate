import { Elysia, t } from "elysia";
import { prisma } from "../../lib/prisma";
import { protectedDocs, requireAccess } from "../../plugins/auth";
import { errorSchema, protectedErrors } from "../../schemas/responses";
import { userListSchema } from "./model";

export const adminRouter = new Elysia({ name: "adminRoutes" })
	.use(requireAccess("admin"))
	.guard(protectedDocs)
	.get(
		"/admin/users",
		async ({ session, query: { page, limit } }) => {
			const users = await prisma.user.findMany({
				select: {
					id: true,
					email: true,
					name: true,
					emailVerified: true,
					role: true,
					banned: true,
					createdAt: true,
					lastLoginAt: true,
				},
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				skip: (page - 1) * limit,
				take: limit,
			});
			return { users, viewer: session.user, page, limit };
		},
		{
			query: t.Object({
				page: t.Integer({ minimum: 1, maximum: 1000000, default: 1 }),
				limit: t.Integer({ minimum: 1, maximum: 100, default: 25 }),
			}),
			response: { 200: userListSchema, 400: errorSchema, ...protectedErrors },
			detail: { tags: ["admin"], summary: "List user profiles" },
		},
	);
