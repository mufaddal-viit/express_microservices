import { z } from "zod";

// Normalize before validating: "  John@Mail.com " and "john@mail.com" are the same account.
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

// Max length matters: hashing a 1 MB "password" with argon2 is a cheap DoS.
export const newPasswordSchema = z.string().min(8).max(128);

const tokenSchema = z.string().min(1).max(200);

export const registerSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  name: z.string().trim().min(1).max(100),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const refreshTokenSchema = z.object({ refreshToken: tokenSchema });
export const verifyEmailSchema = z.object({ token: tokenSchema });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: tokenSchema, password: newPasswordSchema });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
