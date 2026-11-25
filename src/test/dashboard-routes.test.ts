import { describe, expect, it } from "vitest";
import type { Route } from "@/lib/store";
import { splitDashboardRoutes } from "@/features/dashboard/dashboard-routes";

const routes = [
  {
    id: "d",
    code: "RT-400",
    status: "finalizada",
    startedAt: "2026-09-01T12:00:00Z",
    finishedAt: "2026-09-01T13:00:00Z",
  },
  { id: "b", code: "RT-200", status: "atribuida" },
  { id: "f", code: "RT-600", status: "incompleta", startedAt: "2026-10-01T09:00:00Z" },
  { id: "a", code: "RT-100", status: "em_andamento" },
  { id: "c", code: "RT-300", status: "disponivel" },
  { id: "e", code: "RT-500", status: "rascunho" },
] as Route[];

describe("Distribuição de rotas na visão geral", () => {
  it("prioriza as rotas em andamento antes das atribuídas, disponíveis e rascunhos", () => {
    expect(splitDashboardRoutes(routes).active.map((route) => route.id)).toEqual([
      "a",
      "b",
      "c",
      "e",
    ]);
  });
  it("coloca finalizadas e incompletas exclusivamente no histórico", () => {
    expect(splitDashboardRoutes(routes).history.map((route) => route.id)).toEqual(["f", "d"]);
  });
  it("não modifica a ordem do array original", () => {
    splitDashboardRoutes(routes);
    expect(routes.map((route) => route.id)).toEqual(["d", "b", "f", "a", "c", "e"]);
  });
  it("funciona com ausência de rotas", () => {
    expect(splitDashboardRoutes([])).toEqual({ active: [], history: [] });
  });
});
