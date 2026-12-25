import { describe, expect, it } from "vitest";
import { generateToken, hashToken } from "../../src/lib/tokens.js";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../../src/lib/password.js";

describe("tokens", () => {
  it("generates unique, URL-safe 256-bit tokens", () => {
    const a = generateToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(generateToken()).not.toBe(a);
  });

  it("hashes deterministically (so we can look tokens up by hash)", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe("abc");
  });
});

describe("password", () => {
  it("hashes with argon2id and verifies", async () => {
    const hash = await hashPassword("correct horse");
    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(hash, "correct horse")).resolves.toBe(true);
    await expect(verifyPassword(hash, "wrong")).resolves.toBe(false);
  });

  it("returns false for a malformed hash instead of throwing", async () => {
    await expect(verifyPassword("not-a-hash", "x")).resolves.toBe(false);
  });

  it("burnPasswordCheck always returns false", async () => {
    await expect(burnPasswordCheck("anything")).resolves.toBe(false);
  });
});
