import { hash, verify } from "@node-rs/argon2";

// argon2id with OWASP-recommended settings (19 MiB memory, 2 iterations).
// Slow + memory-hard on purpose: makes brute-forcing a leaked hash expensive.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Used when the email doesn't exist. Without it, "unknown email" answers in 1ms and
 * "wrong password" in ~50ms, so attackers could discover which emails have accounts
 * (user enumeration via timing).
 */
export async function burnPasswordCheck(password: string): Promise<false> {
  dummyHash ??= hashPassword("timing-safe-dummy-password");
  await verifyPassword(await dummyHash, password);
  return false;
}
