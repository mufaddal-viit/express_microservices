import { Router } from "express";
import { requireAuth } from "@ecom/auth";
import type { createAuthController } from "./auth.controller.js";

/** Mounted at /auth. Must match docs/API_ENDPOINTS.md → Identity Service. */
export function createAuthRouter(controller: ReturnType<typeof createAuthController>): Router {
  const router = Router();
  router.post("/register", controller.register);
  router.post("/login", controller.login);
  router.post("/refresh", controller.refresh);
  router.post("/logout", requireAuth(), controller.logout);
  router.post("/verify-email", controller.verifyEmail);
  router.post("/forgot-password", controller.forgotPassword);
  router.post("/reset-password", controller.resetPassword);
  return router;
}
