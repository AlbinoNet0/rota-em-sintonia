import { describe, expect, it } from "vitest";
import {
  collaboratorInputSchema,
  INITIAL_MOBILE_PASSWORD,
  mobileAccessConflict,
  mobileAccessInputSchema,
  mobileIdentity,
} from "@/lib/mobile-access-rules";

const linked = {
  status: "ativo",
  isAdmin: false,
  collaboratorId: "c2",
  userId: "user-a",
  userLink: "c2",
  collaboratorUser: "user-a",
};
describe("Mobile access product rules", () => {
  it("maps OP-1057 exactly to the Android technical email and a valid profile handle", () => {
    expect(mobileIdentity("op-1057")).toEqual({
      email: "op-1057@auth.rotaemsintonia.example.com",
      username: "op_1057",
    });
  });
  it("does not infer a prefix or accept missing hyphens", () => {
    expect(() => mobileIdentity("1057")).toThrow();
    expect(() => mobileIdentity("OP1057")).toThrow();
  });
  it("uses the explicitly required initial password", () => {
    expect(INITIAL_MOBILE_PASSWORD).toBe("123456");
  });
  it("rejects inactive collaborators", () => {
    expect(mobileAccessConflict({ ...linked, status: "inativo" })).not.toBeNull();
  });
  it("rejects administrative accounts", () => {
    expect(mobileAccessConflict({ ...linked, isAdmin: true })).not.toBeNull();
  });
  it("rejects a user already linked to another collaborator", () => {
    expect(mobileAccessConflict({ ...linked, userLink: "c1" })).not.toBeNull();
  });
  it("rejects a collaborator already linked to another user", () => {
    expect(mobileAccessConflict({ ...linked, collaboratorUser: "user-b" })).not.toBeNull();
  });
  it("permits an idempotent repeat of the same link", () => {
    expect(mobileAccessConflict(linked)).toBeNull();
  });
  it("permits a new unlinked regular account", () => {
    expect(mobileAccessConflict({ ...linked, userLink: null, collaboratorUser: null })).toBeNull();
  });
  it("preserves existing c2 ids and rejects password/role injection into registrations", () => {
    const data = {
      id: "c2",
      name: "Rafael Souza",
      matricula: "OP-1057",
      phone: "",
      status: "ativo",
    };
    expect(collaboratorInputSchema.parse(data).id).toBe("c2");
    expect(collaboratorInputSchema.safeParse({ ...data, password: "not-stored" }).success).toBe(
      false,
    );
    expect(mobileAccessInputSchema.safeParse({ collaboratorId: "c2", role: "admin" }).success).toBe(
      false,
    );
  });
});
