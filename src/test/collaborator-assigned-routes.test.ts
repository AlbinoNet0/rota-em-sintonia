import { describe, expect, it } from "vitest";
import type { Route } from "@/lib/store";
import { assignedRouteNames } from "@/features/collaborators/assigned-routes";

const definitions = {
  routeGroups: [
    { id: "g1", name: "Rota Fabiano", collaborator_id: "col-1", active: true, archived_at: null },
    { id: "g2", name: "Rota Centro", collaborator_id: "col-2", active: true, archived_at: null },
    {
      id: "g3",
      name: "Rota Arquivada",
      collaborator_id: "col-1",
      active: false,
      archived_at: null,
    },
  ],
  subroutes: [
    {
      id: "s1",
      route_group_id: "g1",
      name: "Sub-rota 01",
      collaborator_override_id: null,
      active: true,
      archived_at: null,
    },
    {
      id: "s2",
      route_group_id: "g1",
      name: "Sub-rota 02",
      collaborator_override_id: "col-2",
      active: true,
      archived_at: null,
    },
    {
      id: "s3",
      route_group_id: "g1",
      name: "Sub-rota desativada",
      collaborator_override_id: null,
      active: false,
      archived_at: null,
    },
    {
      id: "s4",
      route_group_id: "g2",
      name: "Sub-rota 03",
      collaborator_override_id: "col-1",
      active: true,
      archived_at: null,
    },
    {
      id: "s5",
      route_group_id: "g3",
      name: "Sub-rota 04",
      collaborator_override_id: null,
      active: true,
      archived_at: null,
    },
  ],
};

const executions = [
  ...Array.from({ length: 6 }, (_, index) => ({
    id: "daily-" + index,
    routeGroupId: "g1",
    subrouteId: "s1",
    collaboratorId: "col-1",
    scheduledFor: "2026-11-" + String(index + 9).padStart(2, "0"),
    status: "atribuida",
    name: "Rota Fabiano · Sub-rota 01",
  })),
  {
    id: "legacy-day1",
    scheduleId: "schedule-1",
    name: "Rota avulsa",
    collaboratorId: "col-1",
    status: "atribuida",
  },
  {
    id: "legacy-day2",
    scheduleId: "schedule-1",
    name: "Rota avulsa",
    collaboratorId: "col-1",
    status: "atribuida",
  },
  { id: "completed", name: "Rota concluída", collaboratorId: "col-1", status: "finalizada" },
] as Route[];

describe("Rotas atribuídas na lista de colaboradores", () => {
  it("exibe rota-mãe e sub-rota, sem seis repetições por dia", () => {
    const names = assignedRouteNames("col-1", definitions, executions);
    expect(names.filter((name) => name === "Rota Fabiano · Sub-rota 01")).toHaveLength(1);
    expect(names).toContain("Rota Fabiano · Sub-rota 01");
  });

  it("respeita a atribuição individual acima da herança da rota-mãe", () => {
    const one = assignedRouteNames("col-1", definitions, executions);
    const two = assignedRouteNames("col-2", definitions, executions);
    expect(one).not.toContain("Rota Fabiano · Sub-rota 02");
    expect(two).toContain("Rota Fabiano · Sub-rota 02");
    expect(one).toContain("Rota Centro · Sub-rota 03");
    expect(two).not.toContain("Rota Centro · Sub-rota 03");
  });

  it("ignora definições inativas e rotas concluídas", () => {
    const names = assignedRouteNames("col-1", definitions, executions);
    expect(names).not.toContain("Rota Fabiano · Sub-rota desativada");
    expect(names).not.toContain("Rota Arquivada · Sub-rota 04");
    expect(names).not.toContain("Rota concluída");
  });

  it("não repete várias execuções da mesma programação avulsa", () => {
    const names = assignedRouteNames("col-1", definitions, executions);
    expect(names.filter((name) => name === "Rota avulsa")).toHaveLength(1);
  });

  it("não apresenta atribuições de outra conta", () => {
    expect(assignedRouteNames("col-sem-rotas", definitions, executions)).toEqual([]);
  });
});
