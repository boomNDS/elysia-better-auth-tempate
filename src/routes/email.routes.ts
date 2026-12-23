import { Elysia, t } from "elysia";
import { sendEmailSchema } from "../schemas/email";
import { errorSchema, protectedErrors } from "../schemas/responses";
import { sendWelcomeEmail } from "../services/email";
import { limitRequests } from "../services/request-limit";
import { retryAfter } from "../utils/api-error";
import { requireAccess } from "../utils/auth";

export const emailRouter = new Elysia({ name: "emailRoutes" })
	.use(requireAccess("admin"))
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
