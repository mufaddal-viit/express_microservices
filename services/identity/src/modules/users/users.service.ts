import { BadRequestError, ConflictError, NotFoundError } from "@ecom/errors";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { toPublicAddress, toPublicUser } from "../../lib/serializers.js";
import type { UsersRepository } from "./users.repository.js";
import type { CreateAddressInput, UpdateAddressInput } from "./users.schema.js";

const MAX_ADDRESSES = 10;

export function createUsersService(repo: UsersRepository) {
  async function getUserOrThrow(id: string) {
    const user = await repo.findById(id);
    if (!user) throw new NotFoundError("User not found");
    return user;
  }

  async function getAddressOrThrow(userId: string, id: string) {
    // Someone else's address → 404 (not 403): don't reveal that it exists.
    const address = await repo.findAddress(userId, id);
    if (!address) throw new NotFoundError("Address not found");
    return address;
  }

  return {
    async getMe(userId: string) {
      return toPublicUser(await getUserOrThrow(userId));
    },

    async updateMe(userId: string, name: string) {
      await getUserOrThrow(userId);
      return toPublicUser(await repo.updateName(userId, name));
    },

    async changePassword(userId: string, currentPassword: string, newPassword: string) {
      const user = await getUserOrThrow(userId);
      if (!(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new BadRequestError("Current password is incorrect");
      }
      await repo.updatePassword(userId, await hashPassword(newPassword));
    },

    async listAddresses(userId: string) {
      return (await repo.listAddresses(userId)).map(toPublicAddress);
    },

    async createAddress(userId: string, input: CreateAddressInput) {
      const count = await repo.countAddresses(userId);
      if (count >= MAX_ADDRESSES) {
        throw new ConflictError(`You can save at most ${MAX_ADDRESSES} addresses`);
      }
      // The first address is the default automatically.
      const isDefault = input.isDefault ?? count === 0;
      return toPublicAddress(await repo.createAddress(userId, { ...input, isDefault }));
    },

    async updateAddress(userId: string, id: string, input: UpdateAddressInput) {
      await getAddressOrThrow(userId, id);
      return toPublicAddress(await repo.updateAddress(userId, id, input));
    },

    async deleteAddress(userId: string, id: string) {
      await getAddressOrThrow(userId, id);
      await repo.deleteAddress(userId, id);
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
