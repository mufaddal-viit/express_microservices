import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAccessTokenSigner, createAccessTokenVerifier } from "../src/index.js";

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

const settings = { issuer: "identity", audience: "ecom" };
const keys = keyPair();

describe("access tokens", () => {
  it("signs and verifies a token", async () => {
    const sign = await createAccessTokenSigner(keys.privateKey, {
      ...settings,
      expiresInSeconds: 60,
    });
    const verify = await createAccessTokenVerifier(keys.publicKey, settings);
    await expect(verify(await sign({ sub: "user-1", role: "admin" }))).resolves.toEqual({
      sub: "user-1",
      role: "admin",
    });
  });

  it("rejects a token signed by a different key", async () => {
    const other = keyPair();
    const sign = await createAccessTokenSigner(other.privateKey, {
      ...settings,
      expiresInSeconds: 60,
    });
    const verify = await createAccessTokenVerifier(keys.publicKey, settings);
    await expect(verify(await sign({ sub: "u", role: "admin" }))).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("rejects an expired token", async () => {
    const sign = await createAccessTokenSigner(keys.privateKey, {
      ...settings,
      expiresInSeconds: -10,
    });
    const verify = await createAccessTokenVerifier(keys.publicKey, settings);
    await expect(verify(await sign({ sub: "u", role: "customer" }))).rejects.toMatchObject({
      message: "Access token expired",
    });
  });

  it("rejects a token for another audience", async () => {
    const sign = await createAccessTokenSigner(keys.privateKey, {
      issuer: "identity",
      audience: "other-app",
      expiresInSeconds: 60,
    });
    const verify = await createAccessTokenVerifier(keys.publicKey, settings);
    await expect(verify(await sign({ sub: "u", role: "customer" }))).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("rejects an unsigned (alg: none) token", async () => {
    // jose refuses to sign with "none", so build the attacker's token by hand.
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ sub: "attacker", role: "admin", iss: "identity", aud: "ecom" }),
    ).toString("base64url");
    const verify = await createAccessTokenVerifier(keys.publicKey, settings);
    await expect(verify(`${header}.${payload}.`)).rejects.toMatchObject({ statusCode: 401 });
  });
});
