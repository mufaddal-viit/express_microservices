import type { RequestHandler } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import { RedisStore, type RedisReply } from "rate-limit-redis";
import type { Redis } from "ioredis";
import { TooManyRequestsError } from "@ecom/errors";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** Shared counter store. Without Redis, each gateway instance counts separately. */
  redis?: Redis;
  prefix: string;
}

/**
 * Limits requests per client IP per time window.
 * Counters live in Redis so that 3 gateway instances share ONE limit
 * (in-memory counters would let a client get 3× the limit).
 */
export function createRateLimiter({
  windowMs,
  max,
  redis,
  prefix,
}: RateLimitOptions): RequestHandler {
  const store: Store | undefined = redis
    ? new RedisStore({
        prefix: `rl:${prefix}:`,
        sendCommand: (command: string, ...args: string[]) =>
          redis.call(command, ...args) as Promise<RedisReply>,
      })
    : undefined;

  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-8", // RateLimit / RateLimit-Policy response headers
    legacyHeaders: false,
    ...(store && { store }),
    // If Redis is down, let traffic through (fail open) instead of taking the whole
    // API down. Trade-off: no rate limiting during a Redis outage.
    passOnStoreError: true,
    handler: (_req, _res, next) => next(new TooManyRequestsError()),
  });
}
