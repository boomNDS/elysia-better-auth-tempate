import { SignJWT } from "jose";
import { appConfig } from "../../config";
import { prisma } from "../../lib/prisma";
import { createRefreshToken } from "./refresh-tokens";

const key = new TextEncoder().encode(appConfig.jwtSecret);

export const signAccessToken = async (userId: string, email: string) => {
	return new SignJWT({ sub: userId, email })
		.setProtectedHeader({ alg: "HS256", typ: "JWT" })
		.setIssuer("elysia-auth")
		.setAudience("elysia-users")
		.setExpirationTime(appConfig.accessTtl)
		.setIssuedAt()
		.sign(key);
};

export const issueTokens = async (
	user: { id: string; email: string },
	sessionToken: string,
) => {
	const accessToken = await signAccessToken(user.id, user.email);
	const refreshToken = await createRefreshToken(user.id, sessionToken);
	await prisma.user.update({
		where: { id: user.id },
		data: { lastLoginAt: new Date() },
	});
	return { accessToken, refreshToken };
};
