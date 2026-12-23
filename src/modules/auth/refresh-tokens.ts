import { createHash, randomBytes } from "node:crypto";
import { appConfig } from "../../config";
import { prisma } from "../../lib/prisma";
import type { AuthSession } from "../../plugins/auth";

const MAX_ACTIVE_TOKENS = 5;
const digestToken = (token: string) =>
	createHash("sha256").update(token).digest("hex");

function newToken() {
	const token = randomBytes(32).toString("base64url");
	return {
		token,
		data: {
			tokenDigest: digestToken(token),
			expiresAt: new Date(Date.now() + appConfig.refreshTtlMs),
		},
	};
}

export const createRefreshToken = (userId: string, sessionToken: string) =>
	prisma.$transaction(async (tx) => {
		// Serialize concurrent issuers for this user across all workers.
		await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;
		const { id: sessionId } = await tx.session.findUniqueOrThrow({
			where: { token: sessionToken, userId },
			select: { id: true },
		});
		const overflow = await tx.refreshToken.findMany({
			where: { userId, revoked: false, expiresAt: { gt: new Date() } },
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			skip: MAX_ACTIVE_TOKENS - 1,
			select: { id: true },
		});
		if (overflow.length)
			await tx.refreshToken.updateMany({
				where: { id: { in: overflow.map((row) => row.id) } },
				data: { revoked: true },
			});
		const { token, data } = newToken();
		await tx.refreshToken.create({ data: { userId, sessionId, ...data } });
		return token;
	});

function ownedToken(token: string, owner: AuthSession) {
	return {
		tokenDigest: digestToken(token),
		userId: owner.user.id,
		sessionId: owner.session.id,
		revoked: false,
		expiresAt: { gt: new Date() },
	};
}

export const rotateRefreshToken = async (
	currentToken: string,
	owner: AuthSession,
) => {
	const { token, data } = newToken();
	// A single conditional update consumes the old digest exactly once.
	const { count } = await prisma.refreshToken.updateMany({
		where: ownedToken(currentToken, owner),
		data: { ...data, lastUsedAt: new Date() },
	});
	return count === 1 ? token : null;
};

export const revokeAllRefreshTokens = async (userId: string) => {
	await prisma.refreshToken.updateMany({
		where: { userId, revoked: false },
		data: { revoked: true, lastUsedAt: new Date() },
	});
};

export const revokeRefreshToken = async (token: string, owner: AuthSession) => {
	const { count } = await prisma.refreshToken.updateMany({
		where: ownedToken(token, owner),
		data: { revoked: true, lastUsedAt: new Date() },
	});
	return count === 1;
};
