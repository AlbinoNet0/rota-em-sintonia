import type { Route } from "@/lib/store";

export type RouteGroupAssignment = {
  id: string;
  name: string;
  collaborator_id: string | null;
  active: boolean;
  archived_at?: string | null;
};

export type SubrouteAssignment = {
  id: string;
  route_group_id: string;
  name: string;
  collaborator_override_id: string | null;
  active: boolean;
  archived_at?: string | null;
};

export type AssignmentDefinitions = {
  routeGroups: readonly RouteGroupAssignment[];
  subroutes: readonly SubrouteAssignment[];
};

/**
 * A listagem em Colaboradores descreve as atribuições, não as execuções
 * geradas diariamente. Uma sub-rota de segunda a sábado aparece UMA vez.
 * A atribuição individual da sub-rota prevalece sobre a atribuição da mãe.
 */
export function assignedRouteNames(
  collaboratorId: string,
  definitions: AssignmentDefinitions,
  executions: readonly Route[],
): string[] {
  const groupById = new Map(
    definitions.routeGroups
      .filter((group) => group.active && !group.archived_at)
      .map((group) => [group.id, group]),
  );
  const labels = new Map<string, string>();

  for (const subroute of definitions.subroutes) {
    if (!subroute.active || subroute.archived_at) continue;
    const parent = groupById.get(subroute.route_group_id);
    if (!parent) continue;
    const assignedCollaborator = subroute.collaborator_override_id ?? parent.collaborator_id;
    if (assignedCollaborator !== collaboratorId) continue;

    labels.set(`subroute:${subroute.id}`, `${parent.name} · ${subroute.name}`);
  }

  // Mantém as rotas avulsas e as programações antigas, também sem duplicar
  // suas execuções por dia. Sub-rotas atuais vêm das definições acima.
  for (const route of executions) {
    if (
      route.collaboratorId !== collaboratorId ||
      route.subrouteId ||
      route.routeGroupId ||
      !["atribuida", "em_andamento"].includes(route.status)
    )
      continue;

    const key = `standalone:${route.scheduleId ?? route.id}`;
    if (!labels.has(key)) labels.set(key, route.name);
  }

  return [...labels.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Mantém a mesma regra de Colaboradores para Veículos: uma atribuição
 * por sub-rota ativa, herdada da rota principal, sem repetir a cada dia.
 * Rotas avulsas/programadas são agrupadas pela programação.
 */
export function assignedVehicleRouteNames(
  vehicleId: string,
  definitions: {
    routeGroups: readonly (RouteGroupAssignment & { vehicle_id?: string | null })[];
    subroutes: readonly SubrouteAssignment[];
  },
  executions: readonly Route[],
): string[] {
  const groups = new Map(
    definitions.routeGroups
      .filter((group) => group.active && !group.archived_at && group.vehicle_id === vehicleId)
      .map((group) => [group.id, group]),
  );
  const labels = new Map<string, string>();

  for (const subroute of definitions.subroutes) {
    if (!subroute.active || subroute.archived_at) continue;
    const group = groups.get(subroute.route_group_id);
    if (!group) continue;
    labels.set(`subroute:${subroute.id}`, `${group.name} · ${subroute.name}`);
  }

  for (const route of executions) {
    if (
      route.vehicleId !== vehicleId ||
      route.routeGroupId ||
      route.subrouteId ||
      !["atribuida", "em_andamento"].includes(route.status)
    )
      continue;
    const key = `standalone:${route.scheduleId ?? route.id}`;
    if (!labels.has(key)) labels.set(key, route.name);
  }

  return [...labels.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
