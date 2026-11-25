import { describe, expect, it } from "vitest";
import { splitDashboardMotherRoutes } from "@/features/dashboard/dashboard-routes";
import type { Route } from "@/lib/store";

describe("Visão geral por rota-mãe", () => {
  const routes: Route[] = [
    {
      id: "run-1",
      code: "SR-000001",
      routeGroupId: "mother-1",
      subrouteId: "child-1",
      name: "Principal · Manhã",
      points: [],
      status: "atribuida",
      version: 1,
      displayNumber: 1,
    },
    {
      id: "run-2",
      code: "SR-000001",
      routeGroupId: "mother-1",
      subrouteId: "child-1",
      name: "Principal · Manhã",
      points: [],
      status: "atribuida",
      version: 1,
      displayNumber: 2,
    },
    {
      id: "run-3",
      code: "SR-000002",
      routeGroupId: "mother-1",
      subrouteId: "child-2",
      name: "Principal · Tarde",
      points: [],
      status: "em_andamento",
      version: 1,
      displayNumber: 3,
    },
  ];
  const groups = [
    {
      id: "mother-1",
      code: "RT-0001",
      name: "Principal",
      collaborator_id: null,
      vehicle_id: null,
      active: true,
    },
  ];
  const subroutes = [{ route_group_id: "mother-1" }, { route_group_id: "mother-1" }];
  it("mostra uma única mãe, sem duplicar execuções ou sub-rotas", () => {
    const { active, history } = splitDashboardMotherRoutes(routes, groups, subroutes);
    expect(active).toHaveLength(1);
    expect(history).toHaveLength(0);
    expect(active[0]?.code).toBe("RT-0001");
    expect(active[0]?.status).toBe("em_andamento");
    expect(active[0]?.subrouteCount).toBe(2);
    expect(active[0]?.memberRouteIds).toEqual(["run-1", "run-2", "run-3"]);
  });
  it("inclui uma mãe sem ocorrências", () => {
    const { active } = splitDashboardMotherRoutes([], groups, subroutes);
    expect(active).toHaveLength(1);
    expect(active[0]?.status).toBe("disponivel");
  });
});
