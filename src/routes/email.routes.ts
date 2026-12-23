import { Elysia } from "elysia";
import { sendEmailSchema } from "../schemas/email";
import { sendWelcomeEmail } from "../services/email";
import { requireAdmin } from "../utils/auth";

export const emailRouter = new Elysia({ name: "emailRoutes" })
	.use(requireAdmin())
	.post(
		"/email/send",
		async ({ body }) => {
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
