import { describe, expect, it } from "vitest";
import { workspaceSchema } from "@/lib/workspace-schema";
const empty = { collaborators: [], vehicles: [], routes: [], events: [], changes: [], mobile: { online: true, locationPerm: "nao_solicitada" } };
describe("Private prototype payload", () => {
  it("accepts operational payloads without account profile fields", () => {
    expect(workspaceSchema.parse({ ...empty, profile: { name: "Unused" } })).toEqual(empty);
  });
  it("rejects malformed operational states before persistence", () => {
    expect(workspaceSchema.safeParse({ ...empty, mobile: { online: "yes" } }).success).toBe(false);
    expect(workspaceSchema.safeParse({ ...empty, routes: [{ id: "r1", status: "admin" }] }).success).toBe(false);
  });
});