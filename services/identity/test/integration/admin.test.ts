import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, PASSWORD, registerAndLogin, resetDb, setupTestApp } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setupTestApp>>;
let adminId: string;

beforeAll(async () => {
  ctx = await setupTestApp();
});
beforeEach(async () => {
  await resetDb(ctx.db);
  adminId = (await registerAndLogin(ctx.app, "admin@test.com")).userId;
  await ctx.db.user.update({ where: { id: adminId }, data: { role: "admin" } });
});

describe("/admin/users", () => {
  it("403 for customers, 401 for anonymous", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    expect((await request(ctx.app).get("/admin/users").set(as(userId))).status).toBe(403);
    expect((await request(ctx.app).get("/admin/users")).status).toBe(401);
  });

  it("paginates with a cursor, newest first, without repeats", async () => {
    for (let i = 0; i < 4; i++) await registerAndLogin(ctx.app, `u${i}@test.com`);

    const page1 = await request(ctx.app).get("/admin/users?limit=3").set(as(adminId, "admin"));
    expect(page1.body.data).toHaveLength(3);
    expect(page1.body.data[0].email).toBe("u3@test.com");
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(ctx.app)
      .get(`/admin/users?limit=3&cursor=${page1.body.nextCursor}`)
      .set(as(adminId, "admin"));
    expect(page2.body.data).toHaveLength(2); // u0 + admin
    expect(page2.body.nextCursor).toBeNull();

    const ids = [...page1.body.data, ...page2.body.data].map((u: { id: string }) => u.id);
    expect(new Set(ids).size).toBe(5);
  });

  it("filters by search", async () => {
    await registerAndLogin(ctx.app, "findme@test.com");
    const res = await request(ctx.app).get("/admin/users?search=FINDME").set(as(adminId, "admin"));
    expect(res.body.data).toHaveLength(1);
  });

  it("changes a user's role, but not your own", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    const res = await request(ctx.app)
      .patch(`/admin/users/${userId}/role`)
      .set(as(adminId, "admin"))
      .send({ role: "admin" });
    expect(res.body.user.role).toBe("admin");

    const self = await request(ctx.app)
      .patch(`/admin/users/${adminId}/role`)
      .set(as(adminId, "admin"))
      .send({ role: "customer" });
    expect(self.status).toBe(400);
  });

  it("suspending a user blocks login and revokes their sessions", async () => {
    const { userId, email, refreshToken } = await registerAndLogin(ctx.app);
    const res = await request(ctx.app)
      .patch(`/admin/users/${userId}/status`)
      .set(as(adminId, "admin"))
      .send({ status: "suspended" });
    expect(res.body.user.status).toBe("suspended");

    expect((await request(ctx.app).post("/auth/refresh").send({ refreshToken })).status).toBe(401);
    expect(
      (await request(ctx.app).post("/auth/login").send({ email, password: PASSWORD })).status,
    ).toBe(403);
  });

  it("404 for an unknown user", async () => {
    const res = await request(ctx.app)
      .patch("/admin/users/0190a1b2-0000-7000-8000-000000000000/role")
      .set(as(adminId, "admin"))
      .send({ role: "admin" });
    expect(res.status).toBe(404);
  });
});
