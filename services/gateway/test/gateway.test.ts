import { generateKeyPairSync } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAccessTokenSigner, createAccessTokenVerifier } from "@ecom/auth";
import { createLogger } from "@ecom/logger";
import { buildGateway } from "../src/app.js";
import { buildRouteTable } from "../src/routes.js";

const jwt = { issuer: "test-identity", audience: "test-api" };
const logger = createLogger({ service: "gateway-test", level: "silent" });

/** Fake identity service: records what it received and echoes it back. */
let upstream: Server;
let upstreamUrl: string;
let received: { method: string; url: string; headers: Record<string, unknown>; body: unknown }[];

let sign: Awaited<ReturnType<typeof createAccessTokenSigner>>;
let verify: Awaited<ReturnType<typeof createAccessTokenVerifier>>;

beforeAll(async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  sign = await createAccessTokenSigner(
    privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    {
      ...jwt,
      expiresInSeconds: 60,
    },
  );
  verify = await createAccessTokenVerifier(
    publicKey.export({ type: "spki", format: "pem" }).toString(),
    jwt,
  );

  const fake = express();
  fake.use(express.json());
  fake.get("/auth/slow", () => {
    /* never responds */
  });
  fake.all("/{*path}", (req, res) => {
    received.push({ method: req.method, url: req.url, headers: req.headers, body: req.body });
    res.status(200).json({ ok: true });
  });
  await new Promise<void>((resolve) => {
    upstream = fake.listen(0, () => resolve());
  });
  upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
});

afterAll(() => {
  upstream.closeAllConnections();
  upstream.close();
});

beforeEach(() => {
  received = [];
});

function gateway(overrides: { identity?: string; authMax?: number; timeoutMs?: number } = {}) {
  return buildGateway({
    logger,
    verifyAccessToken: verify,
    routes: buildRouteTable({ identity: overrides.identity ?? upstreamUrl }),
    rateLimit: { windowMs: 60_000, max: 1000, authMax: overrides.authMax ?? 1000 },
    corsOrigins: "*",
    trustProxy: 0,
    upstreamTimeoutMs: overrides.timeoutMs ?? 5_000,
  });
}

describe("gateway", () => {
  it("proxies /api/v1/auth/* to identity with path and body intact", async () => {
    const res = await request(gateway())
      .post("/api/v1/auth/login")
      .send({ email: "a@b.com", password: "x" });
    expect(res.status).toBe(200);
    expect(received[0]).toMatchObject({
      method: "POST",
      url: "/auth/login",
      body: { email: "a@b.com", password: "x" },
    });
  });

  it("strips spoofed identity headers from clients", async () => {
    await request(gateway())
      .get("/api/v1/users/me")
      .set("x-user-id", "attacker")
      .set("x-user-role", "admin");
    expect(received[0]?.headers["x-user-id"]).toBeUndefined();
    expect(received[0]?.headers["x-user-role"]).toBeUndefined();
  });

  it("verifies the JWT and forwards identity headers (not the token)", async () => {
    const token = await sign({ sub: "user-42", role: "admin" });
    const res = await request(gateway())
      .get("/api/v1/admin/users")
      .set("authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(received[0]?.headers).toMatchObject({ "x-user-id": "user-42", "x-user-role": "admin" });
    expect(received[0]?.headers.authorization).toBeUndefined();
  });

  it("401 for an invalid token and never calls the service", async () => {
    const res = await request(gateway())
      .get("/api/v1/users/me")
      .set("authorization", "Bearer not-a-jwt");
    expect(res.status).toBe(401);
    expect(received).toHaveLength(0);
  });

  it("401 for a malformed Authorization header", async () => {
    const res = await request(gateway()).get("/api/v1/users/me").set("authorization", "Basic abc");
    expect(res.status).toBe(401);
  });

  it("forwards and returns the same x-request-id", async () => {
    const res = await request(gateway()).get("/api/v1/users/me").set("x-request-id", "trace-1");
    expect(res.headers["x-request-id"]).toBe("trace-1");
    expect(received[0]?.headers["x-request-id"]).toBe("trace-1");
  });

  it("404 for unknown routes", async () => {
    const res = await request(gateway()).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("does not route lookalike prefixes (/authx is not /auth)", async () => {
    const res = await request(gateway()).get("/api/v1/authx/login");
    expect(res.status).toBe(404);
  });

  it("hides internal service-to-service routes (404)", async () => {
    const res = await request(gateway()).post("/api/v1/inventory/reserve").send({});
    expect(res.status).toBe(404);
  });

  it("503 when the upstream service is down", async () => {
    const res = await request(gateway({ identity: "http://127.0.0.1:1" })).get("/api/v1/users/me");
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("504 when the upstream is too slow", async () => {
    const res = await request(gateway({ timeoutMs: 200 })).get("/api/v1/auth/slow");
    expect(res.status).toBe(504);
  });

  it("rate limits sensitive auth endpoints (429)", async () => {
    const app = gateway({ authMax: 2 });
    await request(app).post("/api/v1/auth/login").send({});
    await request(app).post("/api/v1/auth/login").send({});
    const res = await request(app).post("/api/v1/auth/login").send({});
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("serves its own /health", async () => {
    const res = await request(gateway()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.service).toBe("gateway");
  });
});
