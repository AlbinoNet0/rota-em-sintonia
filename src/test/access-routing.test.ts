import { describe, expect, it } from "vitest";
import { destinationFor, overviewIndicators } from "@/lib/access-routing";
describe("access routing", () => {
  it("sends pending second factor to security", () =>
    expect(destinationFor({ isAdmin: true, mfaRequired: true })).toBe("/security"));
  it("sends admins to /admin", () =>
    expect(destinationFor({ isAdmin: true, mfaRequired: false })).toBe("/admin"));
  it("directs collaborator accounts away from the admin panel and web simulation", () =>
    expect(destinationFor({ isAdmin: false, mfaRequired: false })).toBe("/access-denied"));
});
describe("overview indicators", () => {
  const state = {
    collaborators: [
      { id: "a", status: "ativo" },
      { id: "b", status: "ativo" },
      { id: "c", status: "inativo" },
      { id: "d", status: "ativo" },
    ],
    routes: [
      { id: "r1", status: "em_andamento", collaboratorId: "a" },
      { id: "r2", status: "finalizada", collaboratorId: "b" },
      { id: "r3", status: "atribuida", collaboratorId: "d" },
    ],
    events: [
      { routeId: "r1", type: "ocorrencia", sync: "enviado" },
      { routeId: "r1", type: "ocorrencia", sync: "confirmado" },
      { routeId: "r1", type: "ocorrencia", sync: "local" },
      { routeId: "r1", type: "marcador", sync: "enviado" },
      { routeId: "r2", type: "marcador", sync: "confirmado" },
    ],
    changes: [
      { routeId: "r1", status: "recebida" },
      { routeId: "r3", status: "transmitida" },
      { routeId: "r2", status: "aplicada" },
    ],
  } as never;
  const o = overviewIndicators(state);
  it("counts only active collaborators without open work", () =>
    expect(o.availableCollaborators).toBe(1));
  it("counts incidents known centrally", () => expect(o.incidents).toBe(2));
  it("counts distinct routes pending validation", () => expect(o.routesPendingValidation).toBe(2));
  it("counts routes in progress", () => expect(o.routesInProgress).toBe(1));
});
