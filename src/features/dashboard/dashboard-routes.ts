import type { Route, RouteStatus } from "@/lib/store";

const priority: Record<RouteStatus, number> = {
  em_andamento: 0,
  atribuida: 1,
  disponivel: 2,
  rascunho: 3,
  incompleta: 4,
  finalizada: 5,
};

/** Rotas abertas aparecem primeiro; rotas encerradas ficam no histórico. */
export function splitDashboardRoutes(routes: readonly Route[]) {
  const active = routes
    .filter((route) => priority[route.status] < 4)
    .sort(
      (a, b) =>
        priority[a.status] - priority[b.status] ||
        a.code.localeCompare(b.code, "pt-BR"),
    );

  const history = routes
    .filter((route) => priority[route.status] >= 4)
    .sort(
      (a, b) =>
        (b.finishedAt ?? b.startedAt ?? "").localeCompare(
          a.finishedAt ?? a.startedAt ?? "",
        ) || a.code.localeCompare(b.code, "pt-BR"),
    );

  return { active, history };
}
