import { generateKeyPairSync } from "node:crypto";
import { Writable } from "node:stream";
import request from "supertest";
import { inject } from "vitest";
import { createAccessTokenSigner, createAccessTokenVerifier, type Role } from "@ecom/auth";
import { createLogger } from "@ecom/logger";
import { buildApp } from "../../src/app.js";
import { createDb, type Db } from "../../src/db.js";

const jwt = { issuer: "test-identity", audience: "test-api" };

export async function setupTestApp() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const db = createDb(inject("databaseUrl"));

  // Capture dev-token log lines so tests can read reset tokens (only their hashes are in the DB).
  const devTokens: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, cb) {
      const line = JSON.parse(chunk.toString()) as { devToken?: string };
      if (line.devToken) devTokens.push(line.devToken);
      cb();
    },
  });

  const app = buildApp({
    db,
    logger: createLogger({ service: "identity-test", level: "warn", destination }),
    signAccessToken: await createAccessTokenSigner(
      privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      { ...jwt, expiresInSeconds: 900 },
    ),
    accessTokenTtlSeconds: 900,
    refreshTokenTtlDays: 30,
    logDevTokens: true,
  });

  const verifyAccessToken = await createAccessTokenVerifier(
    publicKey.export({ type: "spki", format: "pem" }).toString(),
    jwt,
  );

  return { app, db, verifyAccessToken, devTokens };
}

export async function resetDb(db: Db) {
  await db.$executeRawUnsafe("TRUNCATE users, outbox_events CASCADE");
}

/** Simulates the headers the gateway adds after verifying a JWT. */
export const as = (userId: string, role: Role = "customer") => ({
  "x-user-id": userId,
  "x-user-role": role,
});

export const PASSWORD = "password123";

export async function registerAndLogin(
  app: Parameters<typeof request>[0],
  email = `user-${Math.random().toString(36).slice(2)}@test.com`,
) {
  const reg = await request(app)
    .post("/auth/register")
    .send({ email, password: PASSWORD, name: "Test" });
  const login = await request(app).post("/auth/login").send({ email, password: PASSWORD });
  return {
    userId: reg.body.user.id as string,
    email,
    accessToken: login.body.accessToken as string,
    refreshToken: login.body.refreshToken as string,
  };
}
