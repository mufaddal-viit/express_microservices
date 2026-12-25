import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger, requestContext } from "../src/index.js";

function captureLogger() {
  const lines: Record<string, unknown>[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(JSON.parse(chunk.toString()));
      callback();
    },
  });
  const logger = createLogger({ service: "identity", destination });
  return { logger, lines };
}

describe("createLogger", () => {
  it("writes JSON with service name and ISO timestamp", () => {
    const { logger, lines } = captureLogger();
    logger.info("hello");
    expect(lines[0]).toMatchObject({ service: "identity", msg: "hello", level: 30 });
    expect(String(lines[0]?.time)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("adds requestId and userId from the request context", () => {
    const { logger, lines } = captureLogger();
    requestContext.run({ requestId: "req-1", userId: "user-9" }, () => logger.info("inside"));
    logger.info("outside");
    expect(lines[0]).toMatchObject({ requestId: "req-1", userId: "user-9" });
    expect(lines[1]).not.toHaveProperty("requestId");
  });

  it("keeps the context across async boundaries", async () => {
    const { logger, lines } = captureLogger();
    await requestContext.run({ requestId: "req-async" }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      logger.info("after await");
    });
    expect(lines[0]).toMatchObject({ requestId: "req-async" });
  });

  it("redacts secrets", () => {
    const { logger, lines } = captureLogger();
    logger.info({ body: { email: "a@b.com", password: "hunter2", refreshToken: "rt" } }, "login");
    expect(lines[0]?.body).toEqual({
      email: "a@b.com",
      password: "[REDACTED]",
      refreshToken: "[REDACTED]",
    });
  });
});
