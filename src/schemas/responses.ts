import { t } from "elysia";

export const errorSchema = t.Object({ code: t.String(), message: t.String() });
export const successSchema = t.Object({ success: t.Boolean() });
export const protectedErrors = { 401: errorSchema, 403: errorSchema };
