import { z } from "zod";
import { newPasswordSchema } from "../auth/auth.schema.js";

export const idParamSchema = z.object({ id: z.uuid() });

export const updateMeSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: newPasswordSchema,
});

const addressFields = {
  fullName: z.string().trim().min(1).max(100),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{7,20}$/, "Invalid phone number"),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).nullish(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  postalCode: z.string().trim().min(3).max(12),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a 2-letter ISO country code"),
  isDefault: z.boolean().optional(),
};

export const createAddressSchema = z.object(addressFields);

// PATCH = partial update, but at least one field must be sent.
export const updateAddressSchema = z
  .object(addressFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, "Provide at least one field");

export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
