import type { Request, Response } from "express";
import { idParamSchema } from "../users/users.schema.js";
import type { AdminService } from "./admin.service.js";
import { changeRoleSchema, changeStatusSchema, listUsersQuerySchema } from "./admin.schema.js";

export function createAdminController(service: AdminService) {
  return {
    async listUsers(req: Request, res: Response) {
      res.json(await service.listUsers(listUsersQuerySchema.parse(req.query)));
    },

    async changeRole(req: Request, res: Response) {
      const { id } = idParamSchema.parse(req.params);
      const { role } = changeRoleSchema.parse(req.body);
      res.json({ user: await service.changeRole(req.user!.id, id, role) });
    },

    async changeStatus(req: Request, res: Response) {
      const { id } = idParamSchema.parse(req.params);
      const { status } = changeStatusSchema.parse(req.body);
      res.json({ user: await service.changeStatus(req.user!.id, id, status) });
    },
  };
}
