import { Router } from "express";
import { requireAuth } from "@ecom/auth";
import type { createUsersController } from "./users.controller.js";

/** Mounted at /users. Every route requires a logged-in user. */
export function createUsersRouter(controller: ReturnType<typeof createUsersController>): Router {
  const router = Router();
  router.use(requireAuth());
  router.get("/me", controller.getMe);
  router.patch("/me", controller.updateMe);
  router.patch("/me/password", controller.changePassword);
  router.get("/me/addresses", controller.listAddresses);
  router.post("/me/addresses", controller.createAddress);
  router.patch("/me/addresses/:id", controller.updateAddress);
  router.delete("/me/addresses/:id", controller.deleteAddress);
  return router;
}
