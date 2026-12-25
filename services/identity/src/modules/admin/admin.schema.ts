import { z } from "zod";

export const listUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(100).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  role: z.enum(["customer", "admin"]).optional(),
  status: z.enum(["active", "suspended"]).optional(),
});

export const changeRoleSchema = z.object({ role: z.enum(["customer", "admin"]) });
export const changeStatusSchema = z.object({ status: z.enum(["active", "suspended"]) });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
