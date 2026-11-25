import type { AppState, ChangeRequest, OpEvent, Route } from "./store";

export function isChangeExpired(change: ChangeRequest, now: number): boolean {
  return change.status === "recebida" && !!change.expiresAt && Date.parse(change.expiresAt) <= now;
}

export function expireDueChanges(state: AppState, now: number): AppState {
  if (!state.changes.some((change) => isChangeExpired(change, now))) return state;
  return {
    ...state,
    changes: state.changes.map((change) =>
      isChangeExpired(change, now)
        ? {
            ...change,
            status: "expirada",
            history: [...change.history, { status: "expirada", at: new Date(now).toISOString() }],
          }
        : change,
    ),
  };
}

export function assignedRoutes(state: AppState, collaboratorId: string): Route[] {
  return state.routes.filter((route) => route.collaboratorId === collaboratorId);
}

export function hasExecution(state: AppState, routeId: string): boolean {
  return (
    state.routes.some((route) => route.id === routeId && route.status === "em_andamento") ||
    state.events.some((event) => event.routeId === routeId && event.type === "inicio")
  );
}

export function canEditRoute(state: AppState, routeId: string): boolean {
  const route = state.routes.find((item) => item.id === routeId);
  return (
    !!route &&
    ["rascunho", "disponivel", "atribuida"].includes(route.status) &&
    !hasExecution(state, routeId)
  );
}

export function canAssignRoute(
  state: AppState,
  routeId: string,
  collaboratorId?: string,
  vehicleId?: string,
): boolean {
  if (!canEditRoute(state, routeId)) return false;
  if (
    collaboratorId &&
    !state.collaborators.some((item) => item.id === collaboratorId && item.status === "ativo")
  )
    return false;
  const route = state.routes.find((item) => item.id === routeId);
  return (
    !vehicleId ||
    state.vehicles.some(
      (item) =>
        item.id === vehicleId &&
        (item.status === "disponivel" ||
          (item.id === route?.vehicleId && item.status === "em_uso")),
    )
  );
}

export function canRecordEvent(
  state: AppState,
  event: Omit<OpEvent, "id" | "createdAt" | "sync">,
): boolean {
  const route = state.routes.find((item) => item.id === event.routeId);
  if (
    !route ||
    route.collaboratorId !== state.mobile.collaboratorId ||
    event.collaboratorId !== state.mobile.collaboratorId
  )
    return false;
  if (
    !state.collaborators.some((item) => item.id === event.collaboratorId && item.status === "ativo")
  )
    return false;
  if (route.status !== "atribuida" && route.status !== "em_andamento") return false;
  if (
    !state.mobile.loadedRoutes?.some(
      (item) => item.id === route.id && item.collaboratorId === event.collaboratorId,
    )
  )
    return false;
  if (event.type === "finalizacao") return false;
  if (event.type === "inicio") return !hasExecution(state, route.id);
  if (!hasExecution(state, route.id)) return false;
  if (event.type === "marcador") {
    const points =
      state.mobile.loadedRoutes?.find((item) => item.id === route.id)?.points ?? route.points;
    return (
      points.some((point) => point.id === event.pointId) &&
      !state.events.some(
        (item) =>
          item.routeId === route.id && item.type === "marcador" && item.pointId === event.pointId,
      )
    );
  }
  if (event.type === "localizacao")
    return state.mobile.locationPerm === "concedida" && !!event.coords;
  if (event.type === "ocorrencia") return !!event.category && !!event.note?.trim();
  return false;
}

export function canFinalize(state: AppState, routeId: string): boolean {
  const route = state.routes.find((item) => item.id === routeId);
  return (
    state.mobile.online &&
    !!state.mobile.collaboratorId &&
    route?.collaboratorId === state.mobile.collaboratorId &&
    state.collaborators.some(
      (item) => item.id === state.mobile.collaboratorId && item.status === "ativo",
    ) &&
    !!state.mobile.loadedRoutes?.some((item) => item.id === routeId) &&
    (route.status === "atribuida" || route.status === "em_andamento") &&
    hasExecution(state, routeId)
  );
}

export function canRespondChange(state: AppState, changeId: string, now?: number): boolean {
  const change = state.changes.find((item) => item.id === changeId);
  return (
    state.mobile.online &&
    change?.status === "recebida" &&
    (now === undefined || !isChangeExpired(change, now)) &&
    state.collaborators.some(
      (item) => item.id === state.mobile.collaboratorId && item.status === "ativo",
    ) &&
    state.routes.some(
      (route) =>
        route.id === change.routeId &&
        route.collaboratorId === state.mobile.collaboratorId &&
        route.status === "em_andamento",
    )
  );
}

export function hasCollaboratorHistory(state: AppState, collaboratorId: string): boolean {
  return (
    state.collaborators.some((item) => item.id === collaboratorId && item.hasHistory) ||
    state.events.some((item) => item.collaboratorId === collaboratorId) ||
    state.routes.some((item) => item.collaboratorId === collaboratorId)
  );
}
