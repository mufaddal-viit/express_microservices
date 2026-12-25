import { createHash, randomBytes } from "node:crypto";

/** 256-bit random, URL-safe. Used for refresh, email-verification and reset tokens. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * We store only the hash of a token. SHA-256 (fast) is fine here, unlike for
 * passwords, because tokens are long random values that can't be guessed.
 * Fast + deterministic also lets us look a token up by its hash.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const addMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
export const addDays = (days: number) => new Date(Date.now() + days * 86_400_000);
