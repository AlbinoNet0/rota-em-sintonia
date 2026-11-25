import { describe, expect, it } from "vitest";
import { workspaceSchema } from "@/lib/workspace-schema";
const empty = {
  collaborators: [],
  vehicles: [],
  routes: [],
  events: [],
  changes: [],
  mobile: { online: true, locationPerm: "nao_solicitada" },
};
describe("Private prototype payload", () => {
  it("rejects unexpected profile or privilege fields in operational data", () => {
    expect(workspaceSchema.safeParse({ ...empty, profile: { name: "Unused" } }).success).toBe(
      false,
    );
  });
  it("rejects invalid dates and coordinates", () => {
    const event = {
      id: "e1",
      routeId: "r1",
      collaboratorId: "c1",
      type: "localizacao",
      createdAt: "2026-10-29T12:00:00Z",
      sync: "local",
      coords: { lat: 91, lng: 0, acc: 10 },
    };
    expect(workspaceSchema.safeParse({ ...empty, events: [event] }).success).toBe(false);
    expect(
      workspaceSchema.safeParse({
        ...empty,
        events: [{ ...event, coords: { lat: 0, lng: 0, acc: 10 }, createdAt: "invalid" }],
      }).success,
    ).toBe(false);
  });
  it("normalizes plate formats and rejects duplicates", () => {
    const vehicle = {
      id: "v1",
      plate: "abc1d23",
      model: "Van",
      capacity: "",
      status: "disponivel",
    };
    const parsed = workspaceSchema.parse({ ...empty, vehicles: [vehicle] });
    expect(parsed.vehicles[0]?.plate).toBe("ABC-1D23");
    expect(
      workspaceSchema.safeParse({
        ...empty,
        vehicles: [vehicle, { ...vehicle, id: "v2", plate: "ABC-1D23" }],
      }).success,
    ).toBe(false);
  });
  it("rejects excessive field sizes and malformed phone numbers", () => {
    const collaborator = {
      id: "c1",
      name: "A".repeat(101),
      matricula: "OP-1234",
      phone: "",
      status: "ativo",
      hasHistory: false,
    };
    expect(workspaceSchema.safeParse({ ...empty, collaborators: [collaborator] }).success).toBe(
      false,
    );
    expect(
      workspaceSchema.safeParse({
        ...empty,
        collaborators: [{ ...collaborator, name: "Maria", phone: "123" }],
      }).success,
    ).toBe(false);
  });
  it("rejects malformed operational states before persistence", () => {
    expect(workspaceSchema.safeParse({ ...empty, mobile: { online: "yes" } }).success).toBe(false);
    expect(
      workspaceSchema.safeParse({ ...empty, routes: [{ id: "r1", status: "admin" }] }).success,
    ).toBe(false);
  });
});
