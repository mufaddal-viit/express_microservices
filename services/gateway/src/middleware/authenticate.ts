import type { RequestHandler } from "express";
import { USER_ID_HEADER, USER_ROLE_HEADER, type AccessTokenVerifier } from "@ecom/auth";
import { UnauthorizedError } from "@ecom/errors";
import { requestContext } from "@ecom/logger";

/**
 * 1. ALWAYS delete x-user-id / x-user-role sent by the client. Otherwise anyone
 *    could send "x-user-role: admin" and services would trust it.
 * 2. If there's a Bearer token: verify it (signature, expiry, issuer, audience)
 *    and set the headers ourselves for the upstream service.
 * 3. No token → continue anonymously. Each service decides which routes need auth
 *    (e.g. /products is public, /users/me is not).
 */
export function authenticate(verify: AccessTokenVerifier): RequestHandler {
  return async (req, _res, next) => {
    delete req.headers[USER_ID_HEADER];
    delete req.headers[USER_ROLE_HEADER];

    const header = req.headers.authorization;
    if (!header) return next();

    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return next(new UnauthorizedError("Authorization header must be: Bearer <token>"));
    }

    const claims = await verify(token); // throws 401 on any problem
    req.headers[USER_ID_HEADER] = claims.sub;
    req.headers[USER_ROLE_HEADER] = claims.role;

    // Services verify nothing about the JWT; they trust our headers. Don't forward the token.
    delete req.headers.authorization;

    const ctx = requestContext.get();
    if (ctx) ctx.userId = claims.sub; // gateway logs now include userId
    next();
  };
}
