import type { Prisma, Role, UserStatus } from "../../generated/prisma/client.js";
import type { Db } from "../../db.js";

export interface ListUsersFilter {
  limit: number;
  cursor?: string;
  search?: string;
  role?: Role;
  status?: UserStatus;
}

export function createUsersRepository(db: Db) {
  return {
    findById: (id: string) => db.user.findUnique({ where: { id } }),

    updateName: (id: string, name: string) => db.user.update({ where: { id }, data: { name } }),

    /** New password + revoke all sessions (other devices must log in again). */
    updatePassword(id: string, passwordHash: string) {
      return db.$transaction([
        db.user.update({ where: { id }, data: { passwordHash } }),
        db.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);
    },

    // ---------- Addresses (always scoped by userId: users can only touch their own) ----------

    listAddresses: (userId: string) =>
      db.address.findMany({
        where: { userId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      }),

    countAddresses: (userId: string) => db.address.count({ where: { userId } }),

    findAddress: (userId: string, id: string) => db.address.findFirst({ where: { id, userId } }),

    /** Only one default address per user: unset the others in the same transaction. */
    createAddress(userId: string, data: Omit<Prisma.AddressUncheckedCreateInput, "userId">) {
      return db.$transaction(async (tx) => {
        if (data.isDefault) {
          await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        }
        return tx.address.create({ data: { ...data, userId } });
      });
    },

    updateAddress(userId: string, id: string, data: Prisma.AddressUncheckedUpdateInput) {
      return db.$transaction(async (tx) => {
        if (data.isDefault === true) {
          await tx.address.updateMany({
            where: { userId, id: { not: id } },
            data: { isDefault: false },
          });
        }
        return tx.address.update({ where: { id }, data });
      });
    },

    deleteAddress: (userId: string, id: string) => db.address.deleteMany({ where: { id, userId } }),

    // ---------- Admin ----------

    /**
     * Cursor pagination: "give me 20 users after id X". Unlike OFFSET, it stays fast
     * on page 10,000 and doesn't skip or repeat rows when new users sign up meanwhile.
     * Works because uuid v7 ids are time-ordered.
     */
    listUsers({ limit, cursor, search, role, status }: ListUsersFilter) {
      return db.user.findMany({
        where: {
          ...(role && { role }),
          ...(status && { status }),
          ...(search && {
            OR: [
              { email: { contains: search, mode: "insensitive" } },
              { name: { contains: search, mode: "insensitive" } },
            ],
          }),
          ...(cursor && { id: { lt: cursor } }),
        },
        orderBy: { id: "desc" },
        take: limit + 1, // fetch one extra to know if there is a next page
      });
    },

    updateRole: (id: string, role: Role) => db.user.update({ where: { id }, data: { role } }),

    /** Suspending also revokes all sessions so the user can't refresh tokens. */
    updateStatus(id: string, status: UserStatus) {
      return db.$transaction(async (tx) => {
        const user = await tx.user.update({ where: { id }, data: { status } });
        if (status === "suspended") {
          await tx.refreshToken.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        return user;
      });
    },
  };
}

export type UsersRepository = ReturnType<typeof createUsersRepository>;
