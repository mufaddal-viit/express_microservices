import type { Request, Response } from "express";
import type { UsersService } from "./users.service.js";
import {
  changePasswordSchema,
  createAddressSchema,
  idParamSchema,
  updateAddressSchema,
  updateMeSchema,
} from "./users.schema.js";

// All routes here use requireAuth(), so req.user is always set.
export function createUsersController(service: UsersService) {
  return {
    async getMe(req: Request, res: Response) {
      res.json({ user: await service.getMe(req.user!.id) });
    },

    async updateMe(req: Request, res: Response) {
      const { name } = updateMeSchema.parse(req.body);
      res.json({ user: await service.updateMe(req.user!.id, name) });
    },

    async changePassword(req: Request, res: Response) {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      await service.changePassword(req.user!.id, currentPassword, newPassword);
      res.status(204).end();
    },

    async listAddresses(req: Request, res: Response) {
      res.json({ data: await service.listAddresses(req.user!.id) });
    },

    async createAddress(req: Request, res: Response) {
      const address = await service.createAddress(
        req.user!.id,
        createAddressSchema.parse(req.body),
      );
      res.status(201).json({ address });
    },

    async updateAddress(req: Request, res: Response) {
      const { id } = idParamSchema.parse(req.params);
      const address = await service.updateAddress(
        req.user!.id,
        id,
        updateAddressSchema.parse(req.body),
      );
      res.json({ address });
    },

    async deleteAddress(req: Request, res: Response) {
      const { id } = idParamSchema.parse(req.params);
      await service.deleteAddress(req.user!.id, id);
      res.status(204).end();
    },
  };
}
