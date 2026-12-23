import { Elysia } from "elysia";
import { sendEmailSchema } from "../schemas/email";
import { sendWelcomeEmail } from "../services/email";
import { limitRequests } from "../services/request-limit";
import { requireAdmin } from "../utils/auth";

export const emailRouter = new Elysia({ name: "emailRoutes" })
	.use(requireAdmin())
	.post(
		"/email/send",
		async ({ body, session }) => {
			const limited = await limitRequests(
				`welcome:${session.user.id}`,
				5,
				60000,
			);
			if (limited) return limited;
			await sendWelcomeEmail(body.to, body.name);

			return {
				sent: true,
			};
		},
		{
			body: sendEmailSchema,
			detail: {
				summary: "Send welcome email via Resend using React Email template",
				tags: ["email"],
			},
		},
	);
