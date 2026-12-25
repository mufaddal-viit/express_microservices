import type { TokenType } from "../../generated/prisma/client.js";
import type { Db, Tx } from "../../db.js";
import { addOutboxEvent } from "../../outbox/outbox.js";

interface NewRefreshToken {
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
}

/** All database access for authentication. No business rules here, only queries. */
export function createAuthRepository(db: Db) {
  return {
    findUserByEmail: (email: string) => db.user.findUnique({ where: { email } }),

    findUserById: (id: string) => db.user.findUnique({ where: { id } }),

    /** User + verification token + user.registered event: all or nothing. */
    createUser(
      data: { email: string; name: string; passwordHash: string },
      verification: { tokenHash: string; expiresAt: Date; rawToken: string },
    ) {
      return db.$transaction(async (tx) => {
        const user = await tx.user.create({ data });
        await tx.userToken.create({
          data: {
            userId: user.id,
            type: "email_verification",
            tokenHash: verification.tokenHash,
            expiresAt: verification.expiresAt,
          },
        });
        await addOutboxEvent(tx, "user.registered", {
          userId: user.id,
          email: user.email,
          name: user.name,
          // Notification service emails this link. Travels only on the internal broker.
          verificationToken: verification.rawToken,
        });
        return user;
      });
    },

    createRefreshToken: (data: NewRefreshToken) => db.refreshToken.create({ data }),

    findRefreshToken: (tokenHash: string) => db.refreshToken.findUnique({ where: { tokenHash } }),

    /**
     * Revoke the old token and create its replacement atomically.
     * `updateMany ... where revokedAt: null` makes this race-safe: if two requests
     * use the same token at the same time, only one can revoke it.
     */
    rotateRefreshToken(oldId: string, next: NewRefreshToken) {
      return db.$transaction(async (tx) => {
        const created = await tx.refreshToken.create({ data: next });
        const { count } = await tx.refreshToken.updateMany({
          where: { id: oldId, revokedAt: null },
          data: { revokedAt: new Date(), replacedById: created.id },
        });
        if (count === 0) throw new RotationConflict();
        return created;
      });
    },

    revokeFamily: (familyId: string) =>
      db.refreshToken.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),

    revokeRefreshToken: (tokenHash: string, userId: string) =>
      db.refreshToken.updateMany({
        where: { tokenHash, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),

    findValidUserToken: (tokenHash: string, type: TokenType) =>
      db.userToken.findFirst({
        where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } },
      }),

    verifyEmail(tokenId: string, userId: string) {
      return db.$transaction(async (tx) => {
        await markTokenUsed(tx, tokenId);
        await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
      });
    },

    /** Only the newest reset link works: older unused ones are invalidated. */
    createPasswordResetToken(userId: string, tokenHash: string, expiresAt: Date) {
      return db.$transaction(async (tx) => {
        await tx.userToken.updateMany({
          where: { userId, type: "password_reset", usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.userToken.create({
          data: { userId, type: "password_reset", tokenHash, expiresAt },
        });
      });
    },

    /** New password + log out everywhere (revoke all refresh tokens). */
    resetPassword(tokenId: string, userId: string, passwordHash: string) {
      return db.$transaction(async (tx) => {
        await markTokenUsed(tx, tokenId);
        await tx.user.update({ where: { id: userId }, data: { passwordHash } });
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
    },
  };
}

/** Single-use guarantee: fails if the token was used concurrently. */
async function markTokenUsed(tx: Tx, tokenId: string) {
  const { count } = await tx.userToken.updateMany({
    where: { id: tokenId, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (count === 0) throw new RotationConflict();
}

export class RotationConflict extends Error {
  override name = "RotationConflict";
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
