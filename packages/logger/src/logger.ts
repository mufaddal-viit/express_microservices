import {
  pino,
  stdTimeFunctions,
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from "pino";
import { requestContext } from "./context.js";

export type { Logger };

export interface CreateLoggerOptions {
  service: string;
  level?: string;
  /** Human-readable output for local dev. Production must stay JSON. */
  pretty?: boolean;
  /** Custom output stream (used in tests). Defaults to stdout. */
  destination?: DestinationStream;
}

export function createLogger({
  service,
  level = "info",
  pretty = false,
  destination,
}: CreateLoggerOptions): Logger {
  const options: LoggerOptions = {
    level,
    base: { service },
    timestamp: stdTimeFunctions.isoTime,
    // Adds requestId/userId to every log line written during a request.
    mixin() {
      const ctx = requestContext.get();
      if (!ctx) return {};
      return ctx.userId
        ? { requestId: ctx.requestId, userId: ctx.userId }
        : { requestId: ctx.requestId };
    },
    // Never leak secrets into logs.
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        'res.headers["set-cookie"]',
        "*.password",
        "*.token",
        "*.accessToken",
        "*.refreshToken",
      ],
      censor: "[REDACTED]",
    },
  };

  if (pretty) {
    return pino({
      ...options,
      transport: {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "SYS:HH:MM:ss" },
      },
    });
  }
  return destination ? pino(options, destination) : pino(options);
}
