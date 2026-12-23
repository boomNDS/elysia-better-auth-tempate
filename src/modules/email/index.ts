import { Elysia, t } from "elysia";
import { limitRequests } from "../../lib/request-limit";
import { protectedDocs, requireAccess } from "../../plugins/auth";
import { errorSchema, protectedErrors } from "../../schemas/responses";
import { retryAfter } from "../../utils/api-error";
import { sendEmailSchema } from "./model";
import { sendWelcomeEmail } from "./service";

export const emailRouter = new Elysia({ name: "emailRoutes" })
	.use(requireAccess("admin"))
	.guard(protectedDocs)
	.post(
		"/email/send",
		async ({ body, session, set }) => {
			const limited = await limitRequests(
				`welcome:${session.user.id}`,
				5,
				60000,
			);
			if (limited) return retryAfter(set, limited);
			await sendWelcomeEmail(body.to, body.name);

			return {
				sent: true,
			};
		},
		{
			body: sendEmailSchema,
			response: {
				200: t.Object({ sent: t.Boolean() }),
				400: errorSchema,
				...protectedErrors,
				429: errorSchema,
			},
			detail: {
				summary: "Send welcome email via Resend using React Email template",
				tags: ["email"],
			},
		},
	);
