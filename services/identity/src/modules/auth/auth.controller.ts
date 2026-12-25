import type { Request, Response } from "express";
import type { AuthService } from "./auth.service.js";
import {
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.schema.js";

/**
 * HTTP layer only: validate input → call service → send response.
 * `schema.parse` throws ZodError on bad input → errorHandler returns 400.
 * Express 5 forwards errors from async handlers automatically (no try/catch).
 */
export function createAuthController(service: AuthService) {
  return {
    async register(req: Request, res: Response) {
      const user = await service.register(registerSchema.parse(req.body));
      res.status(201).json({ user });
    },

    async login(req: Request, res: Response) {
      res.json(await service.login(loginSchema.parse(req.body)));
    },

    async refresh(req: Request, res: Response) {
      const { refreshToken } = refreshTokenSchema.parse(req.body);
      res.json(await service.refresh(refreshToken));
    },

    async logout(req: Request, res: Response) {
      const { refreshToken } = refreshTokenSchema.parse(req.body);
      await service.logout(req.user!.id, refreshToken);
      res.status(204).end();
    },

    async verifyEmail(req: Request, res: Response) {
      await service.verifyEmail(verifyEmailSchema.parse(req.body).token);
      res.status(204).end();
    },

    async forgotPassword(req: Request, res: Response) {
      await service.forgotPassword(forgotPasswordSchema.parse(req.body).email);
      res.status(202).json({ message: "If the email exists, a reset link has been sent" });
    },

    async resetPassword(req: Request, res: Response) {
      const { token, password } = resetPasswordSchema.parse(req.body);
      await service.resetPassword(token, password);
      res.status(204).end();
    },
  };
}
