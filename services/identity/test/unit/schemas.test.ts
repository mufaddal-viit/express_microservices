import { describe, expect, it } from "vitest";
import { registerSchema } from "../../src/modules/auth/auth.schema.js";
import { createAddressSchema, updateAddressSchema } from "../../src/modules/users/users.schema.js";

describe("registerSchema", () => {
  it("normalizes email to trimmed lowercase", () => {
    const parsed = registerSchema.parse({
      email: "  John@Mail.COM ",
      password: "password123",
      name: " John ",
    });
    expect(parsed.email).toBe("john@mail.com");
    expect(parsed.name).toBe("John");
  });

  it("rejects short and huge passwords", () => {
    const base = { email: "a@b.com", name: "A" };
    expect(registerSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "x".repeat(129) }).success).toBe(false);
  });
});

describe("address schemas", () => {
  const valid = {
    fullName: "Asha Rao",
    phone: "+91 98765 43210",
    line1: "12 MG Road",
    city: "Bengaluru",
    state: "KA",
    postalCode: "560001",
    country: "in",
  };

  it("uppercases the country code", () => {
    expect(createAddressSchema.parse(valid).country).toBe("IN");
  });

  it("rejects an empty PATCH body", () => {
    expect(updateAddressSchema.safeParse({}).success).toBe(false);
  });
});
