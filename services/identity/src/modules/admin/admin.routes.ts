import { Router } from "express";
import { requireRole } from "@ecom/auth";
import type { createAdminController } from "./admin.controller.js";

/** Mounted at /admin/users. Admins only (RBAC). */
export function createAdminRouter(controller: ReturnType<typeof createAdminController>): Router {
  const router = Router();
  router.use(requireRole("admin"));
  router.get("/", controller.listUsers);
  router.patch("/:id/role", controller.changeRole);
  router.patch("/:id/status", controller.changeStatus);
  return router;
}
