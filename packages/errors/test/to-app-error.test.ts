import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError, NotFoundError, toAppError } from "../src/index.js";

describe("toAppError", () => {
  it("passes AppErrors through", () => {
    const err = new NotFoundError("Product not found");
    expect(toAppError(err)).toBe(err);
  });

  it("maps ZodError to 400 VALIDATION_ERROR with field details", () => {
    const result = z.object({ email: z.email() }).safeParse({ email: "nope" });
    const appError = toAppError(result.error);
    expect(appError.statusCode).toBe(400);
    expect(appError.code).toBe("VALIDATION_ERROR");
    expect(appError.details).toEqual([expect.objectContaining({ path: "email" })]);
  });

  it("maps unknown errors to 500 and keeps the cause", () => {
    const original = new Error("db exploded");
    const appError = toAppError(original);
    expect(appError).toBeInstanceOf(AppError);
    expect(appError.statusCode).toBe(500);
    expect(appError.cause).toBe(original);
  });
});
