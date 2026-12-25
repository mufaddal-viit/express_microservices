import { importPKCS8, importSPKI, jwtVerify, SignJWT, errors as joseErrors } from "jose";
import { UnauthorizedError } from "@ecom/errors";
import { isRole, type AccessTokenClaims } from "./types.js";

const ALG = "RS256";

export interface JwtSettings {
  issuer: string;
  audience: string;
}

/**
 * RS256 = asymmetric signing.
 *  - Identity holds the PRIVATE key → the only service that can create tokens.
 *  - Gateway holds the PUBLIC key → can verify tokens but never forge them.
 * With HS256 (shared secret) every verifier could also mint admin tokens.
 */
export async function createAccessTokenSigner(
  privateKeyPem: string,
  { issuer, audience, expiresInSeconds }: JwtSettings & { expiresInSeconds: number },
) {
  const key = await importPKCS8(privateKeyPem, ALG);

  return async (claims: AccessTokenClaims): Promise<string> =>
    new SignJWT({ role: claims.role })
      .setProtectedHeader({ alg: ALG, typ: "JWT" })
      .setSubject(claims.sub)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(`${expiresInSeconds}s`)
      .sign(key);
}

export async function createAccessTokenVerifier(
  publicKeyPem: string,
  { issuer, audience }: JwtSettings,
) {
  const key = await importSPKI(publicKeyPem, ALG);

  return async (token: string): Promise<AccessTokenClaims> => {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer,
        audience,
        algorithms: [ALG], // never let the token choose its own algorithm ("alg: none" attack)
      });
      if (typeof payload.sub !== "string" || !isRole(payload.role)) {
        throw new UnauthorizedError("Invalid access token");
      }
      return { sub: payload.sub, role: payload.role };
    } catch (err) {
      if (err instanceof joseErrors.JWTExpired) throw new UnauthorizedError("Access token expired");
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError("Invalid access token");
    }
  };
}

export type AccessTokenVerifier = Awaited<ReturnType<typeof createAccessTokenVerifier>>;
export type AccessTokenSigner = Awaited<ReturnType<typeof createAccessTokenSigner>>;
