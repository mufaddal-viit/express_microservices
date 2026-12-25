import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, PASSWORD, registerAndLogin, resetDb, setupTestApp } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setupTestApp>>;

beforeAll(async () => {
  ctx = await setupTestApp();
});
beforeEach(() => resetDb(ctx.db));

const address = {
  fullName: "Asha Rao",
  phone: "+91 98765 43210",
  line1: "12 MG Road",
  city: "Bengaluru",
  state: "KA",
  postalCode: "560001",
  country: "IN",
};

describe("/users/me", () => {
  it("401 without a user", async () => {
    expect((await request(ctx.app).get("/users/me")).status).toBe(401);
  });

  it("returns and updates the profile", async () => {
    const { userId, email } = await registerAndLogin(ctx.app);
    const me = await request(ctx.app).get("/users/me").set(as(userId));
    expect(me.body.user).toMatchObject({ id: userId, email });

    const updated = await request(ctx.app)
      .patch("/users/me")
      .set(as(userId))
      .send({ name: "Renamed" });
    expect(updated.body.user.name).toBe("Renamed");
  });

  it("changes password only with the correct current password", async () => {
    const { userId, email } = await registerAndLogin(ctx.app);
    const wrong = await request(ctx.app)
      .patch("/users/me/password")
      .set(as(userId))
      .send({ currentPassword: "nope", newPassword: "new-password-1" });
    expect(wrong.status).toBe(400);

    const ok = await request(ctx.app)
      .patch("/users/me/password")
      .set(as(userId))
      .send({ currentPassword: PASSWORD, newPassword: "new-password-1" });
    expect(ok.status).toBe(204);

    const login = await request(ctx.app)
      .post("/auth/login")
      .send({ email, password: "new-password-1" });
    expect(login.status).toBe(200);
  });
});

describe("/users/me/addresses", () => {
  it("first address becomes default; a new default replaces the old one", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    const first = await request(ctx.app).post("/users/me/addresses").set(as(userId)).send(address);
    expect(first.status).toBe(201);
    expect(first.body.address.isDefault).toBe(true);

    await request(ctx.app)
      .post("/users/me/addresses")
      .set(as(userId))
      .send({ ...address, line1: "99 Other St", isDefault: true });

    const list = await request(ctx.app).get("/users/me/addresses").set(as(userId));
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
    expect(list.body.data[0].line1).toBe("99 Other St");
  });

  it("users cannot see or change other users' addresses (404)", async () => {
    const owner = await registerAndLogin(ctx.app);
    const other = await registerAndLogin(ctx.app);
    const created = await request(ctx.app)
      .post("/users/me/addresses")
      .set(as(owner.userId))
      .send(address);

    const res = await request(ctx.app)
      .patch(`/users/me/addresses/${created.body.address.id}`)
      .set(as(other.userId))
      .send({ city: "Hacked" });
    expect(res.status).toBe(404);

    const del = await request(ctx.app)
      .delete(`/users/me/addresses/${created.body.address.id}`)
      .set(as(other.userId));
    expect(del.status).toBe(404);
  });

  it("400 for a non-uuid id", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    const res = await request(ctx.app)
      .patch("/users/me/addresses/not-a-uuid")
      .set(as(userId))
      .send({ city: "X" });
    expect(res.status).toBe(400);
  });

  it("limits a user to 10 addresses", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    for (let i = 0; i < 10; i++) {
      await request(ctx.app).post("/users/me/addresses").set(as(userId)).send(address);
    }
    const res = await request(ctx.app).post("/users/me/addresses").set(as(userId)).send(address);
    expect(res.status).toBe(409);
  });

  it("deletes an address", async () => {
    const { userId } = await registerAndLogin(ctx.app);
    const created = await request(ctx.app)
      .post("/users/me/addresses")
      .set(as(userId))
      .send(address);
    const del = await request(ctx.app)
      .delete(`/users/me/addresses/${created.body.address.id}`)
      .set(as(userId));
    expect(del.status).toBe(204);
  });
});
