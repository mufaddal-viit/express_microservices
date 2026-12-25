import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { requestContext } from "@ecom/logger";
import { createHttpClient } from "../src/index.js";

let server: Server | undefined;

function startUpstream(handler: Parameters<typeof createServer>[1]): Promise<string> {
  return new Promise((resolve) => {
    server = createServer(handler).listen(0, () => {
      resolve(`http://127.0.0.1:${(server!.address() as AddressInfo).port}`);
    });
  });
}

afterEach(
  () => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())),
);

describe("createHttpClient", () => {
  it("retries GET on 5xx and then succeeds", async () => {
    let calls = 0;
    const baseUrl = await startUpstream((_req, res) => {
      calls++;
      res.statusCode = calls < 3 ? 503 : 200;
      res.end(JSON.stringify({ ok: true }));
    });
    const client = createHttpClient({ baseUrl, retries: 2 });
    await expect(client.get("/x")).resolves.toEqual({ ok: true });
    expect(calls).toBe(3);
  });

  it("never retries POST (not idempotent)", async () => {
    let calls = 0;
    const baseUrl = await startUpstream((_req, res) => {
      calls++;
      res.statusCode = 500;
      res.end();
    });
    const client = createHttpClient({ baseUrl, retries: 2 });
    await expect(client.post("/orders", {})).rejects.toMatchObject({ statusCode: 502 });
    expect(calls).toBe(1);
  });

  it("passes upstream 4xx errors through with their code", async () => {
    const baseUrl = await startUpstream((_req, res) => {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { code: "NOT_FOUND", message: "Product not found" } }));
    });
    const client = createHttpClient({ baseUrl });
    await expect(client.get("/products/1")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
      message: "Product not found",
    });
  });

  it("times out slow upstreams with 503", async () => {
    const baseUrl = await startUpstream(() => {
      /* never responds */
    });
    const client = createHttpClient({ baseUrl, timeoutMs: 100, retries: 0 });
    await expect(client.get("/slow")).rejects.toMatchObject({ statusCode: 503 });
    server?.closeAllConnections();
  });

  it("forwards x-request-id from the request context", async () => {
    let seen: string | undefined;
    const baseUrl = await startUpstream((req, res) => {
      seen = req.headers["x-request-id"] as string;
      res.end("{}");
    });
    const client = createHttpClient({ baseUrl });
    await requestContext.run({ requestId: "req-777" }, () => client.get("/x"));
    expect(seen).toBe("req-777");
  });
});
