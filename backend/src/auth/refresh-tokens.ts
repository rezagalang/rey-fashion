import { createHash, randomBytes, randomUUID } from "node:crypto";
import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";
import { authTokenConfig } from "../config/env.js";
import { signAccessToken } from "./jwt.js";
import { logger } from "../config/logger.js";
import { toPublicUser, type PublicUser } from "./types.js";

const REFRESH_TOKEN_TTL_MS = authTokenConfig.refreshTokenTtlSeconds * 1000;

export function generateRefreshToken(): string {
  return randomBytes(authTokenConfig.refreshTokenByteLength).toString("hex");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type RefreshTokenClient = Pick<typeof prisma, "refreshToken">;

async function revokeFamily(tx: RefreshTokenClient, familyId: string): Promise<void> {
  await tx.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeRefreshTokenFamily(familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function createRefreshTokenForUser(userId: string): Promise<string> {
  const familyId = randomUUID();
  const token = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashRefreshToken(token),
      familyId,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  });
  return token;
}

export type RefreshRotationResult =
  | {
      status: "rotated";
      accessToken: string;
      user: PublicUser;
      newRefreshToken: string | null;
    }
  | { status: "reuse" }
  | { status: "expired" }
  | { status: "invalid" };

export async function rotateRefreshToken(rawToken: string): Promise<RefreshRotationResult> {
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    // Atomically claim the presented token: only the first concurrent request
    // can flip revokedAt from null to set it.
    const claimed = await tx.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });

    if (claimed.count === 1) {
      const token = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (!token) {
        return { status: "invalid" };
      }
      const newToken = generateRefreshToken();
      await tx.refreshToken.create({
        data: {
          userId: token.userId,
          tokenHash: hashRefreshToken(newToken),
          familyId: token.familyId,
          expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
        },
      });
      const user = await tx.user.findUnique({ where: { id: token.userId } });
      if (!user) {
        return { status: "invalid" };
      }
      return {
        status: "rotated",
        accessToken: signAccessToken(user.id),
        user: toPublicUser(user),
        newRefreshToken: newToken,
      };
    }

    const token = await tx.refreshToken.findUnique({ where: { tokenHash } });
    if (!token) {
      return { status: "invalid" };
    }
    if (token.revokedAt !== null) {
      // Reuse of a revoked token: revoke the whole family.
      await revokeFamily(tx, token.familyId);
      logger.warn(
        { familyId: token.familyId },
        "Refresh token reuse detected; family revoked",
      );
      return { status: "reuse" };
    }
    if (token.expiresAt.getTime() <= Date.now()) {
      // Expired tokens are rejected without revoking the family.
      return { status: "expired" };
    }
    return { status: "invalid" };
  });
}
