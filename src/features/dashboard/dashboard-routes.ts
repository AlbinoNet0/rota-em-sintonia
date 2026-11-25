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
      (a, b) => priority[a.status] - priority[b.status] || a.code.localeCompare(b.code, "pt-BR"),
    );

  const history = routes
    .filter((route) => priority[route.status] >= 4)
    .sort(
      (a, b) =>
        (b.finishedAt ?? b.startedAt ?? "").localeCompare(a.finishedAt ?? a.startedAt ?? "") ||
        a.code.localeCompare(b.code, "pt-BR"),
    );

  return { active, history };
}

// Uma rota-mãe tem apenas um card, independentemente das ocorrências agendadas.
export type DashboardMotherRoute = Route & {
  isMotherGroup: boolean;
  subrouteCount: number;
  memberRouteIds: string[];
};

type MotherDefinition = {
  id: string;
  code: string;
  name: string;
  collaborator_id: string | null;
  vehicle_id: string | null;
  active: boolean;
};

type SubrouteDefinition = { route_group_id: string };

export function splitDashboardMotherRoutes(
  routes: readonly Route[],
  mothers: readonly MotherDefinition[],
  subroutes: readonly SubrouteDefinition[],
): { active: DashboardMotherRoute[]; history: DashboardMotherRoute[] } {
  const groupEntries: DashboardMotherRoute[] = mothers.map((mother) => {
    const children = routes.filter(
      (route) => route.routeGroupId === mother.id && !route.archivedAt,
    );
    const representative = [...children].sort(
      (a, b) =>
        priority[a.status] - priority[b.status] ||
        (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""),
    )[0];
    return {
      id: `mother:${mother.id}`,
      code: mother.code,
      name: mother.name,
      status: representative?.status ?? (mother.active ? "disponivel" : "rascunho"),
      points: representative?.points ?? [],
      collaboratorId: mother.collaborator_id ?? representative?.collaboratorId,
      vehicleId: mother.vehicle_id ?? representative?.vehicleId,
      startedAt: representative?.startedAt,
      finishedAt: representative?.finishedAt,
      version: representative?.version ?? 1,
      routeGroupId: mother.id,
      isMotherGroup: true,
      subrouteCount: subroutes.filter((subroute) => subroute.route_group_id === mother.id).length,
      memberRouteIds: children.map((route) => route.id),
    };
  });

  const standaloneMothers: DashboardMotherRoute[] = routes
    .filter((route) => !route.routeGroupId && !route.scheduledAt && !route.archivedAt)
    .map((route) => {
      const occurrences = routes.filter((item) =>
        Boolean(route.recurrence?.id && item.scheduleId === route.recurrence.id),
      );
      const members = [route, ...occurrences];
      const representative =
        [...members].sort((a, b) => priority[a.status] - priority[b.status])[0] ?? route;
      return {
        ...route,
        status: representative.status,
        isMotherGroup: false,
        subrouteCount: 0,
        memberRouteIds: members.map((member) => member.id),
      };
    });
  const entries = [...groupEntries, ...standaloneMothers];
  const byPriority = (a: DashboardMotherRoute, b: DashboardMotherRoute) =>
    priority[a.status] - priority[b.status] || a.code.localeCompare(b.code, "pt-BR");
  return {
    active: entries.filter((route) => priority[route.status] < 4).sort(byPriority),
    history: entries
      .filter((route) => priority[route.status] >= 4)
      .sort(
        (a, b) =>
          (b.finishedAt ?? b.startedAt ?? "").localeCompare(a.finishedAt ?? a.startedAt ?? "") ||
          a.code.localeCompare(b.code, "pt-BR"),
      ),
  };
}
