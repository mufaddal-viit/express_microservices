import { describe, expect, it } from "vitest";
import { z } from "zod";
import { baseEnvSchema, ConfigError, loadConfig } from "../src/index.js";

describe("loadConfig", () => {
  const schema = baseEnvSchema.extend({ DATABASE_URL: z.url() });

  it("parses and coerces valid env", () => {
    const config = loadConfig(schema, {
      SERVICE_NAME: "identity",
      PORT: "4001",
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
    });
    expect(config.PORT).toBe(4001);
    expect(config.NODE_ENV).toBe("development");
    expect(config.LOG_LEVEL).toBe("info");
  });

  it("throws ConfigError listing every invalid variable", () => {
    expect(() => loadConfig(schema, { PORT: "abc" })).toThrowError(ConfigError);
    try {
      loadConfig(schema, { PORT: "abc" });
    } catch (err) {
      const message = (err as Error).message;
      expect(message).toContain("SERVICE_NAME");
      expect(message).toContain("PORT");
      expect(message).toContain("DATABASE_URL");
    }
  });
});
