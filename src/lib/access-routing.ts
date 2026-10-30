import type { AppState } from "@/lib/store";

export type AccountAccess = { isAdmin: boolean; mfaRequired: boolean };
export type AccessDestination = "/security" | "/admin" | "/mobile";

export function destinationFor(access: AccountAccess): AccessDestination {
  if (access.mfaRequired) return "/security";
  return access.isAdmin ? "/admin" : "/mobile";
}

const OPEN_WORK = ["atribuida", "em_andamento"];
const PENDING_CHANGE = ["criada", "transmitida", "recebida"];

export function overviewIndicators(state: Pick<AppState, "routes" | "collaborators" | "events" | "changes">) {
  const known = state.events.filter((e) => e.sync === "enviado" || e.sync === "confirmado");
  const busy = new Set(state.routes.filter((r) => r.collaboratorId && OPEN_WORK.includes(r.status)).map((r) => r.collaboratorId));
  const pendingRoutes = new Set([
    ...known.filter((e) => e.sync === "enviado").map((e) => e.routeId),
    ...state.changes.filter((c) => PENDING_CHANGE.includes(c.status)).map((c) => c.routeId),
  ]);
  const markers = known.filter((e) => e.type === "marcador");
  return {
    routesInProgress: state.routes.filter((r) => r.status === "em_andamento").length,
    availableCollaborators: state.collaborators.filter((c) => c.status === "ativo" && !busy.has(c.id)).length,
    incidents: known.filter((e) => e.type === "ocorrencia").length,
    routesPendingValidation: pendingRoutes.size,
    markersConfirmed: markers.filter((e) => e.sync === "confirmado").length,
    markersAwaiting: markers.filter((e) => e.sync === "enviado").length,
  };
}
