import { BadRequestError, NotFoundError } from "@ecom/errors";
import type { Role, UserStatus } from "../../generated/prisma/client.js";
import { toPublicUser } from "../../lib/serializers.js";
import type { UsersRepository } from "../users/users.repository.js";
import type { ListUsersQuery } from "./admin.schema.js";

// Cursors are opaque to clients (base64), so we can change the format later.
const encodeCursor = (id: string) => Buffer.from(id).toString("base64url");
const decodeCursor = (cursor: string) => {
  const id = Buffer.from(cursor, "base64url").toString();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestError("Invalid cursor");
  return id;
};

export function createAdminService(repo: UsersRepository) {
  async function ensureUserExists(id: string) {
    if (!(await repo.findById(id))) throw new NotFoundError("User not found");
  }

  return {
    async listUsers({ cursor, ...query }: ListUsersQuery) {
      const rows = await repo.listUsers({
        ...query,
        ...(cursor && { cursor: decodeCursor(cursor) }),
      });
      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const last = page.at(-1);
      return {
        data: page.map(toPublicUser),
        nextCursor: hasMore && last ? encodeCursor(last.id) : null,
      };
    },

    // Admins can't change their own role/status: prevents locking out the last admin by accident.
    async changeRole(actorId: string, userId: string, role: Role) {
      if (actorId === userId) throw new BadRequestError("You cannot change your own role");
      await ensureUserExists(userId);
      return toPublicUser(await repo.updateRole(userId, role));
    },

    async changeStatus(actorId: string, userId: string, status: UserStatus) {
      if (actorId === userId) throw new BadRequestError("You cannot change your own status");
      await ensureUserExists(userId);
      return toPublicUser(await repo.updateStatus(userId, status));
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
