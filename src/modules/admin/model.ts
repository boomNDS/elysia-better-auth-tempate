import { t } from "elysia";
import { profile, userSchema } from "../auth/model";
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
