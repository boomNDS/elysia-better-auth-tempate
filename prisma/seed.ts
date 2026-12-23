import { z } from "zod";
import { appConfig } from "../src/config";
import { prisma } from "../src/lib/prisma";
import { authService } from "../src/modules/auth/service";

export async function seedAdmin(email: string, password: string) {
	const credentials = z
		.object({
			email: z.email().toLowerCase(),
			password: z
				.string()
				.min(Math.max(12, appConfig.signupMinPasswordLength))
				.max(128),
		})
		.parse({ email, password });
	const existing = await prisma.user.findUnique({
		where: { email: credentials.email },
		select: { id: true, role: true },
	});
	if (existing) {
		if (existing.role !== appConfig.adminRole)
			throw new Error("Refusing to promote an existing user");
		return existing.id;
	}
	const { user } = await authService.api.createUser({
		body: {
			...credentials,
			name: "Admin User",
			data: { role: appConfig.adminRole, emailVerified: true },
		},
	});
	return user.id;
}

if (import.meta.main) {
	try {
		const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
		if (!SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD)
			throw new Error(
				"Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD before seeding",
			);
		await seedAdmin(SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD);
		console.log("Admin seed complete. Existing accounts were left unchanged.");
	} finally {
		await prisma.$disconnect();
	}
}
