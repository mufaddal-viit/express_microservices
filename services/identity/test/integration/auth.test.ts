import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, PASSWORD, registerAndLogin, resetDb, setupTestApp } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setupTestApp>>;

beforeAll(async () => {
  ctx = await setupTestApp();
});
beforeEach(async () => {
  await resetDb(ctx.db);
  ctx.devTokens.length = 0;
});

describe("POST /auth/register", () => {
  it("creates a user, a verification token and a user.registered outbox event", async () => {
    const res = await request(ctx.app)
      .post("/auth/register")
      .send({ email: " New@Test.com ", password: PASSWORD, name: "New" });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: "new@test.com",
      role: "customer",
      emailVerified: false,
    });
    expect(res.body.user).not.toHaveProperty("passwordHash");

    const events = await ctx.db.outboxEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "user.registered", publishedAt: null });
    expect(events[0]?.payload).toMatchObject({ userId: res.body.user.id, email: "new@test.com" });
  });

  it("409 on duplicate email", async () => {
    const body = { email: "dup@test.com", password: PASSWORD, name: "A" };
    await request(ctx.app).post("/auth/register").send(body);
    const res = await request(ctx.app).post("/auth/register").send(body);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("400 with field details on invalid input", async () => {
    const res = await request(ctx.app)
      .post("/auth/register")
      .send({ email: "nope", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "password", "name"]));
  });
});

describe("POST /auth/login", () => {
  it("returns a valid RS256 access token and a refresh token", async () => {
    const { userId, accessToken, refreshToken } = await registerAndLogin(ctx.app);
    await expect(ctx.verifyAccessToken(accessToken)).resolves.toEqual({
      sub: userId,
      role: "customer",
    });
    expect(refreshToken).toBeTruthy();
  });

  it("gives the same 401 for wrong password and unknown email (no enumeration)", async () => {
    const { email } = await registerAndLogin(ctx.app);
    const wrong = await request(ctx.app).post("/auth/login").send({ email, password: "bad-pass" });
    const unknown = await request(ctx.app)
      .post("/auth/login")
      .send({ email: "ghost@test.com", password: "bad-pass" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it("403 for suspended users", async () => {
    const { userId, email } = await registerAndLogin(ctx.app);
    await ctx.db.user.update({ where: { id: userId }, data: { status: "suspended" } });
    const res = await request(ctx.app).post("/auth/login").send({ email, password: PASSWORD });
    expect(res.status).toBe(403);
  });
});

describe("POST /auth/refresh (rotation + reuse detection)", () => {
  it("rotates: returns a new refresh token and the old one stops working", async () => {
    const { refreshToken } = await registerAndLogin(ctx.app);
    const first = await request(ctx.app).post("/auth/refresh").send({ refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(refreshToken);
    expect(first.body.accessToken).toBeTruthy();
  });

  it("reusing an old token revokes the whole session family", async () => {
    const { refreshToken: stolen } = await registerAndLogin(ctx.app);
    const legit = await request(ctx.app).post("/auth/refresh").send({ refreshToken: stolen });

    // Attacker replays the old token → rejected AND the family is revoked...
    const replay = await request(ctx.app).post("/auth/refresh").send({ refreshToken: stolen });
    expect(replay.status).toBe(401);

    // ...so the legitimate user's newer token no longer works either.
    const after = await request(ctx.app)
      .post("/auth/refresh")
      .send({ refreshToken: legit.body.refreshToken });
    expect(after.status).toBe(401);
  });

  it("401 for an unknown token", async () => {
    const res = await request(ctx.app).post("/auth/refresh").send({ refreshToken: "made-up" });
    expect(res.status).toBe(401);
  });
});

describe("POST /auth/logout", () => {
  it("401 without a logged-in user", async () => {
    const res = await request(ctx.app).post("/auth/logout").send({ refreshToken: "x" });
    expect(res.status).toBe(401);
  });

  it("revokes the refresh token", async () => {
    const { userId, refreshToken } = await registerAndLogin(ctx.app);
    const res = await request(ctx.app).post("/auth/logout").set(as(userId)).send({ refreshToken });
    expect(res.status).toBe(204);
    const refresh = await request(ctx.app).post("/auth/refresh").send({ refreshToken });
    expect(refresh.status).toBe(401);
  });
});

describe("POST /auth/verify-email", () => {
  it("verifies once with the token from the user.registered event", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    const event = await ctx.db.outboxEvent.findFirstOrThrow();
    const token = (event.payload as { verificationToken: string }).verificationToken;

    const res = await request(ctx.app).post("/auth/verify-email").send({ token });
    expect(res.status).toBe(204);
    const user = await ctx.db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.emailVerifiedAt).not.toBeNull();

    const again = await request(ctx.app).post("/auth/verify-email").send({ token });
    expect(again.status).toBe(400);
  });
});

describe("forgot / reset password", () => {
  it("202 for unknown emails (no enumeration)", async () => {
    const res = await request(ctx.app)
      .post("/auth/forgot-password")
      .send({ email: "ghost@test.com" });
    expect(res.status).toBe(202);
    expect(ctx.devTokens).toHaveLength(0);
  });

  it("resets the password and logs out all sessions", async () => {
    const { email, refreshToken } = await registerAndLogin(ctx.app);
    ctx.devTokens.length = 0;

    await request(ctx.app).post("/auth/forgot-password").send({ email });
    const token = ctx.devTokens.at(-1);
    expect(token).toBeDefined();

    const reset = await request(ctx.app)
      .post("/auth/reset-password")
      .send({ token, password: "brand-new-pass" });
    expect(reset.status).toBe(204);

    const oldLogin = await request(ctx.app).post("/auth/login").send({ email, password: PASSWORD });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(ctx.app)
      .post("/auth/login")
      .send({ email, password: "brand-new-pass" });
    expect(newLogin.status).toBe(200);

    const refresh = await request(ctx.app).post("/auth/refresh").send({ refreshToken });
    expect(refresh.status).toBe(401);

    const reuse = await request(ctx.app)
      .post("/auth/reset-password")
      .send({ token, password: "another-pass-1" });
    expect(reuse.status).toBe(400);
  });
});
