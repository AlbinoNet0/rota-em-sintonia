import { describe, expect, it } from "vitest";
import {
  signupSchema,
  permitsAdministration,
  passwordSchema,
  codeSchema,
} from "@/lib/account-schema";
describe("Account security rules", () => {
  it("normalizes email and username", () => {
    expect(
      signupSchema.parse({
        email: " USER@EXAMPLE.COM ",
        username: " Neto_123 ",
        password: "sample-pass-123",
      }),
    ).toEqual({ email: "user@example.com", username: "neto_123", password: "sample-pass-123" });
  });
  it("rejects invalid email and username formats", () => {
    expect(
      signupSchema.safeParse({ email: "neto", username: "neto_123", password: "sample-pass-123" })
        .success,
    ).toBe(false);
    expect(
      signupSchema.safeParse({
        email: "neto@example.com",
        username: "a!",
        password: "sample-pass-123",
      }).success,
    ).toBe(false);
  });
  it("does not accept role injection at signup", () => {
    expect(
      signupSchema.safeParse({
        email: "neto@example.com",
        username: "neto",
        password: "sample-pass-123",
        role: "admin",
      }).success,
    ).toBe(false);
  });
  it("requires explicit administration and completed MFA", () => {
    expect(permitsAdministration(false, false)).toBe(false);
    expect(permitsAdministration(true, true)).toBe(false);
    expect(permitsAdministration(true, false)).toBe(true);
  });
  it("limits passwords and accepts exactly six MFA digits", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("a".repeat(129)).success).toBe(false);
    expect(codeSchema.safeParse("123456").success).toBe(true);
    expect(codeSchema.safeParse("12345x").success).toBe(false);
  });
});
