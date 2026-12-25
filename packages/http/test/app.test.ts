import { describe, expect, it } from "vitest";
import request from "supertest";
import { NotFoundError } from "@ecom/errors";
import { createLogger } from "@ecom/logger";
import { createServiceApp } from "../src/index.js";

const logger = createLogger({ service: "test", level: "silent" });

function buildApp(healthChecks = {}) {
  return createServiceApp({
    service: "test",
    logger,
    healthChecks,
    routes: (app) => {
      app.get("/items/:id", (req) => {
        throw new NotFoundError(`Item ${req.params.id} not found`);
      });
      app.get("/boom", () => {
        throw new Error("secret db details");
      });
      app.post("/echo", (req, res) => {
        res.json(req.body);
      });
    },
  });
}

describe("createServiceApp", () => {
  it("returns 200 on /health when all checks pass", async () => {
    const res = await request(buildApp({ db: async () => true })).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", service: "test", checks: { db: "up" } });
  });

  it("returns 503 on /health when a check fails", async () => {
    const res = await request(
      buildApp({
        db: async () => {
          throw new Error("down");
        },
      }),
    ).get("/health");
    expect(res.status).toBe(503);
    expect(res.body.checks.db).toBe("down");
  });

  it("exposes Prometheus metrics", async () => {
    const res = await request(buildApp()).get("/metrics");
    expect(res.status).toBe(200);
    expect(res.text).toContain("http_request_duration_seconds");
  });

  it("generates an x-request-id and includes it in error responses", async () => {
    const res = await request(buildApp()).get("/items/42");
    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toBeDefined();
    expect(res.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Item 42 not found",
        requestId: res.headers["x-request-id"],
      },
    });
  });

  it("reuses an incoming x-request-id", async () => {
    const res = await request(buildApp()).get("/items/1").set("x-request-id", "abc-123");
    expect(res.headers["x-request-id"]).toBe("abc-123");
  });

  it("hides internal error details behind a 500", async () => {
    const res = await request(buildApp()).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(res.body.error.message).toBe("Internal server error");
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });

  it("returns 400 INVALID_JSON for malformed bodies", async () => {
    const res = await request(buildApp())
      .post("/echo")
      .set("content-type", "application/json")
      .send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("returns 404 in the standard format for unknown routes", async () => {
    const res = await request(buildApp()).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("sets security headers and hides x-powered-by", async () => {
    const res = await request(buildApp()).get("/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });
});
