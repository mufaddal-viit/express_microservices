import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "@ecom/errors";
import { attachUser, requireAuth, requireRole } from "../src/index.js";

const silentLogger = { warn() {}, error() {} } as unknown as Parameters<typeof errorHandler>[0];

function buildApp() {
  const app = express();
  app.use(attachUser());
  app.get("/me", requireAuth(), (req, res) => res.json(req.user));
  app.get("/admin", requireRole("admin"), (_req, res) => res.json({ ok: true }));
  app.use(errorHandler(silentLogger));
  return app;
}

describe("auth middleware", () => {
  it("401 without gateway headers", async () => {
    const res = await request(buildApp()).get("/me");
    expect(res.status).toBe(401);
  });

  it("reads the user from gateway headers", async () => {
    const res = await request(buildApp())
      .get("/me")
      .set("x-user-id", "u1")
      .set("x-user-role", "customer");
    expect(res.body).toEqual({ id: "u1", role: "customer" });
  });

  it("ignores an unknown role", async () => {
    const res = await request(buildApp())
      .get("/me")
      .set("x-user-id", "u1")
      .set("x-user-role", "superuser");
    expect(res.status).toBe(401);
  });

  it("403 when role is not allowed", async () => {
    const res = await request(buildApp())
      .get("/admin")
      .set("x-user-id", "u1")
      .set("x-user-role", "customer");
    expect(res.status).toBe(403);
  });

  it("allows admins", async () => {
    const res = await request(buildApp())
      .get("/admin")
      .set("x-user-id", "u1")
      .set("x-user-role", "admin");
    expect(res.status).toBe(200);
  });
});
