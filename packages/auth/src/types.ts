export const ROLES = ["customer", "admin"] as const;
export type Role = (typeof ROLES)[number];

export interface AuthUser {
  id: string;
  role: Role;
}

/** Claims inside our access token (JWT). Kept small: it's sent with every request. */
export interface AccessTokenClaims {
  sub: string; // user id
  role: Role;
}

// Adds `req.user` to Express's Request type in every service that imports @ecom/auth.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
