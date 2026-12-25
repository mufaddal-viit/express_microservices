import { randomUUID } from "node:crypto";
import type { AccessTokenSigner } from "@ecom/auth";
import { BadRequestError, ConflictError, ForbiddenError, UnauthorizedError } from "@ecom/errors";
import type { Logger } from "@ecom/logger";
import type { User } from "../../generated/prisma/client.js";
import { isUniqueViolation } from "../../db.js";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../../lib/password.js";
import { toPublicUser } from "../../lib/serializers.js";
import { addDays, addMinutes, generateToken, hashToken } from "../../lib/tokens.js";
import { RotationConflict, type AuthRepository } from "./auth.repository.js";
import type { LoginInput, RegisterInput } from "./auth.schema.js";

const EMAIL_VERIFICATION_TTL_MINUTES = 24 * 60;
const PASSWORD_RESET_TTL_MINUTES = 30;

interface AuthServiceDeps {
  repo: AuthRepository;
  signAccessToken: AccessTokenSigner;
  logger: Logger;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  /** Dev only: log raw tokens until the Notification service (Phase 5) sends emails. */
  logDevTokens: boolean;
}

/** Business rules for authentication. Knows nothing about HTTP (no req/res). */
export function createAuthService(deps: AuthServiceDeps) {
  const { repo, signAccessToken, logger } = deps;
  const invalidRefresh = () => new UnauthorizedError("Invalid refresh token");

  async function issueTokens(user: User, familyId: string = randomUUID()) {
    const refreshToken = generateToken();
    await repo.createRefreshToken({
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      familyId,
      expiresAt: addDays(deps.refreshTokenTtlDays),
    });
    return {
      accessToken: await signAccessToken({ sub: user.id, role: user.role }),
      refreshToken,
      tokenType: "Bearer" as const,
      expiresIn: deps.accessTokenTtlSeconds,
    };
  }

  function devLog(message: string, token: string) {
    if (deps.logDevTokens) logger.warn({ devToken: token }, `[DEV ONLY] ${message}`);
  }

  return {
    async register(input: RegisterInput) {
      const rawToken = generateToken();
      try {
        const user = await repo.createUser(
          {
            email: input.email,
            name: input.name,
            passwordHash: await hashPassword(input.password),
          },
          {
            rawToken,
            tokenHash: hashToken(rawToken),
            expiresAt: addMinutes(EMAIL_VERIFICATION_TTL_MINUTES),
          },
        );
        devLog("Email verification token", rawToken);
        return toPublicUser(user);
      } catch (err) {
        if (isUniqueViolation(err)) throw new ConflictError("Email is already registered");
        throw err;
      }
    },

    async login(input: LoginInput) {
      const user = await repo.findUserByEmail(input.email);
      const valid = user
        ? await verifyPassword(user.passwordHash, input.password)
        : await burnPasswordCheck(input.password);

      // Same message for "no such email" and "wrong password" → no user enumeration.
      if (!user || !valid) throw new UnauthorizedError("Invalid email or password");
      if (user.status === "suspended") throw new ForbiddenError("Account is suspended");

      return { user: toPublicUser(user), ...(await issueTokens(user)) };
    },

    /**
     * Refresh-token ROTATION: every refresh returns a new refresh token and
     * revokes the old one. If a revoked token shows up again, someone copied it
     * (stolen token), so we revoke the whole session family and force a re-login.
     */
    async refresh(refreshToken: string) {
      const record = await repo.findRefreshToken(hashToken(refreshToken));
      if (!record) throw invalidRefresh();

      if (record.revokedAt) {
        await repo.revokeFamily(record.familyId);
        logger.warn(
          { userId: record.userId, familyId: record.familyId },
          "Refresh token reuse detected, session revoked",
        );
        throw invalidRefresh();
      }
      if (record.expiresAt <= new Date()) throw invalidRefresh();

      const user = await repo.findUserById(record.userId);
      if (!user || user.status === "suspended") {
        await repo.revokeFamily(record.familyId);
        throw invalidRefresh();
      }

      const next = generateToken();
      try {
        await repo.rotateRefreshToken(record.id, {
          userId: user.id,
          tokenHash: hashToken(next),
          familyId: record.familyId,
          expiresAt: addDays(deps.refreshTokenTtlDays),
        });
      } catch (err) {
        if (err instanceof RotationConflict) {
          // Same token used twice at the same moment → treat as theft.
          await repo.revokeFamily(record.familyId);
          throw invalidRefresh();
        }
        throw err;
      }

      return {
        accessToken: await signAccessToken({ sub: user.id, role: user.role }),
        refreshToken: next,
        tokenType: "Bearer" as const,
        expiresIn: deps.accessTokenTtlSeconds,
      };
    },

    /** Revokes this session's refresh token. The access token simply expires (≤15 min). */
    async logout(userId: string, refreshToken: string) {
      await repo.revokeRefreshToken(hashToken(refreshToken), userId);
    },

    async verifyEmail(token: string) {
      const record = await repo.findValidUserToken(hashToken(token), "email_verification");
      if (!record) throw new BadRequestError("Invalid or expired token");
      try {
        await repo.verifyEmail(record.id, record.userId);
      } catch (err) {
        if (err instanceof RotationConflict) throw new BadRequestError("Invalid or expired token");
        throw err;
      }
    },

    /** Always succeeds from the caller's view, so it can't be used to discover emails. */
    async forgotPassword(email: string) {
      const user = await repo.findUserByEmail(email);
      if (!user || user.status === "suspended") return;
      const rawToken = generateToken();
      await repo.createPasswordResetToken(
        user.id,
        hashToken(rawToken),
        addMinutes(PASSWORD_RESET_TTL_MINUTES),
      );
      devLog("Password reset token", rawToken);
    },

    async resetPassword(token: string, password: string) {
      const record = await repo.findValidUserToken(hashToken(token), "password_reset");
      if (!record) throw new BadRequestError("Invalid or expired token");
      try {
        await repo.resetPassword(record.id, record.userId, await hashPassword(password));
      } catch (err) {
        if (err instanceof RotationConflict) throw new BadRequestError("Invalid or expired token");
        throw err;
      }
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
