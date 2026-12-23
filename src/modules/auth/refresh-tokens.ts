import { createHash } from "node:crypto";
import { appConfig } from "../../config";
import { prisma } from "../../lib/prisma";
import type { AuthSession } from "../../plugins/auth";

const MAX_ACTIVE_TOKENS = 5;

const digestToken = (token: string) =>
	createHash("sha256").update(token).digest("hex");

export const createRefreshToken = async (
	userId: string,
	sessionToken: string,
) => {
	const { id: sessionId } = await prisma.session.findUniqueOrThrow({
		where: { token: sessionToken, userId },
		select: { id: true },
	});
	const activeCount = await prisma.refreshToken.count({
		where: {
			userId,
			revoked: false,
			expiresAt: { gt: new Date() },
		},
	});

	if (activeCount >= MAX_ACTIVE_TOKENS) {
		const oldest = await prisma.refreshToken.findMany({
			where: {
				userId,
				revoked: false,
				expiresAt: { gt: new Date() },
			},
			orderBy: { createdAt: "asc" },
			take: 1,
		});

		if (oldest[0]) {
			await prisma.refreshToken.update({
				where: { id: oldest[0].id },
				data: { revoked: true, lastUsedAt: new Date() },
			});
		}
	}

	const token = crypto.randomUUID() + crypto.randomUUID();
	const tokenDigest = digestToken(token);
	const tokenHash = await Bun.password.hash(token, {
		algorithm: "bcrypt",
		cost: 10,
	});

	await prisma.refreshToken.create({
		data: {
			userId,
			sessionId,
			tokenDigest,
			tokenHash,
			expiresAt: new Date(Date.now() + appConfig.refreshTtlMs),
		},
	});

	return token;
};

export const rotateRefreshToken = async (
	currentToken: string,
	owner: AuthSession,
) => {
	const digest = digestToken(currentToken);

	const record = await prisma.refreshToken.findFirst({
		where: {
			tokenDigest: digest,
			expiresAt: { gt: new Date() },
			revoked: false,
			userId: owner.user.id,
			sessionId: owner.session.id,
		},
	});

	if (!record) return null;

	const ok = await Bun.password.verify(currentToken, record.tokenHash);
	if (!ok) return null;

	const newToken = crypto.randomUUID() + crypto.randomUUID();
	const newDigest = digestToken(newToken);
	const newHash = await Bun.password.hash(newToken, {
		algorithm: "bcrypt",
		cost: 10,
	});

	return prisma.$transaction(async (tx) => {
		const claimed = await tx.refreshToken.updateMany({
			where: { id: record.id, revoked: false, expiresAt: { gt: new Date() } },
			data: { revoked: true, lastUsedAt: new Date() },
		});
		if (!claimed.count) return null;
		await tx.refreshToken.create({
			data: {
				userId: owner.user.id,
				sessionId: owner.session.id,
				tokenDigest: newDigest,
				tokenHash: newHash,
				expiresAt: new Date(Date.now() + appConfig.refreshTtlMs),
			},
		});
		return newToken;
	});
};

export const revokeAllRefreshTokens = async (userId: string) => {
	await prisma.refreshToken.updateMany({
		where: { userId, revoked: false },
		data: { revoked: true, lastUsedAt: new Date() },
	});
};

export const revokeRefreshToken = async (token: string, owner: AuthSession) => {
	const { count } = await prisma.refreshToken.updateMany({
		where: {
			tokenDigest: digestToken(token),
			userId: owner.user.id,
			sessionId: owner.session.id,
			revoked: false,
		},
		data: { revoked: true, lastUsedAt: new Date() },
	});
	return count === 1;
};
