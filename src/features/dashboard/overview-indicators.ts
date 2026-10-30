import type { AppState } from "@/lib/store";

/**
 * Contagens do protótipo: apenas eventos "enviado" ou "confirmado"
 * são considerados conhecidos pelo ambiente central simulado.
 */
export function overviewIndicators(
  state: Pick<AppState, "routes" | "collaborators" | "events" | "changes">,
) {
  const knownEvents = state.events.filter(
    (e) => e.sync === "enviado" || e.sync === "confirmado",
  );
  const assignedOpenRoutes = new Set(
    state.routes
      .filter(
        (r) =>
          r.collaboratorId &&
          (r.status === "atribuida" || r.status === "em_andamento"),
      )
      .map((r) => r.collaboratorId),
  );
  const routesPending = new Set([
    ...knownEvents.filter((e) => e.sync === "enviado").map((e) => e.routeId),
    ...state.changes
      .filter((c) => ["criada", "transmitida", "recebida"].includes(c.status))
      .map((c) => c.routeId),
  ]);
  const markers = knownEvents.filter((e) => e.type === "marcador");
  return {
    routesInProgress: state.routes.filter((r) => r.status === "em_andamento").length,
    availableCollaborators: state.collaborators.filter(
      (c) => c.status === "ativo" && !assignedOpenRoutes.has(c.id),
    ).length,
    incidents: knownEvents.filter((e) => e.type === "ocorrencia").length,
    routesPendingValidation: routesPending.size,
    markersRegistered: markers.length,
    markersConfirmed: markers.filter((e) => e.sync === "confirmado").length,
    markersAwaiting: markers.filter((e) => e.sync === "enviado").length,
  };
}
