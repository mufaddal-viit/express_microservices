import type { RequestHandler } from "express";
import { ForbiddenError, UnauthorizedError } from "@ecom/errors";
import { isRole, type Role } from "./types.js";

/**
 * Identity headers set by the GATEWAY after it verifies the JWT.
 * The gateway deletes these headers from every incoming client request,
 * so a client can never fake them. Services are only reachable via the gateway.
 */
export const USER_ID_HEADER = "x-user-id";
export const USER_ROLE_HEADER = "x-user-role";

/** Reads the user from gateway headers into `req.user` (if present). Never rejects. */
export function attachUser(): RequestHandler {
  return (req, _res, next) => {
    const id = req.header(USER_ID_HEADER);
    const role = req.header(USER_ROLE_HEADER);
    if (id && isRole(role)) req.user = { id, role };
    next();
  };
}

/** Route guard: 401 if not logged in. */
export function requireAuth(): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    next();
  };
}

/** Route guard: 401 if not logged in, 403 if logged in without the right role (RBAC). */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!roles.includes(req.user.role)) return next(new ForbiddenError());
    next();
  };
}
