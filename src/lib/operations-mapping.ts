import type {
  AppState,
  ChangeRequest,
  ChangeStatus,
  Collaborator,
  EventType,
  OpEvent,
  Point,
  Route,
  RouteStatus,
  Vehicle,
  VehicleStatus,
} from "./store";
import { formatRouteDisplayNumber, formatSubrouteNumber } from "./route-identifiers";

export type OperationsData = Pick<
  AppState,
  "collaborators" | "vehicles" | "routes" | "events" | "changes"
>;

type Rows = {
  collaborators: { id: string; name: string; matricula: string; phone: string; status: string }[];
  vehicles: {
    id: string;
    plate: string;
    model: string;
    capacity: string;
    status: string;
    archived_at: string | null;
  }[];
  routes: {
    id: string;
    display_number: number;
    code: string;
    name: string;
    status: string;
    collaborator_id: string | null;
    vehicle_id: string | null;
    version: number;
    started_at: string | null;
    finished_at: string | null;
    scheduled_for: string | null;
    scheduled_at: string | null;
    archived_at: string | null;
    route_group_id: string | null;
    subroute_id: string | null;
    schedule_id: string | null;
  }[];
  subroutes?: { id: string; code: string | null }[];
  schedules: {
    id: string;
    route_id: string;
    weekdays: number[];
    starts_on: string;
    ends_on: string | null;
    scheduled_time: string;
    time_zone: string;
    active: boolean;
  }[];
  points: {
    id: string;
    route_id: string;
    route_version: number;
    position: number;
    name: string;
    address: string;
    lat: number | null;
    lng: number | null;
  }[];
  events: {
    id: string;
    route_id: string;
    collaborator_id: string;
    event_type: string;
    point_id: string | null;
    note: string | null;
    category: string | null;
    lat: number | null;
    lng: number | null;
    accuracy: number | null;
    occurred_at: string;
    received_at: string;
  }[];
  changes: {
    id: string;
    route_id: string;
    description: string;
    new_points: unknown;
    status: string;
    expires_at: string | null;
    created_at: string;
    responded_at: string | null;
  }[];
};

/** Status do banco (contrato do APK) → vocabulário da interface. */
export const changeStatusFromDb: Record<string, ChangeStatus> = {
  pendente: "transmitida",
  recebida: "recebida",
  aplicada: "aplicada",
  recusada: "recusada",
  expirada: "expirada",
};

export function formatPlate(raw: string) {
  const p = raw.replace("-", "").toUpperCase();
  return p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
}

function asPoints(value: unknown): Point[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((p) =>
    p && typeof p === "object" && typeof (p as Point).id === "string"
      ? [
          {
            id: (p as Point).id,
            name: String((p as Point).name ?? ""),
            address: String((p as Point).address ?? ""),
            lat: typeof (p as Point).lat === "number" ? (p as Point).lat : undefined,
            lng: typeof (p as Point).lng === "number" ? (p as Point).lng : undefined,
          },
        ]
      : [],
  );
}

export function mapOperations(rows: Rows): OperationsData {
  const subrouteCodes = new Map((rows.subroutes ?? []).map((s) => [s.id, s.code]));
  const scheduleByRoute = new Map(rows.schedules.map((schedule) => [schedule.route_id, schedule]));
  const pointsByVersion = new Map<string, Rows["points"]>();
  for (const point of rows.points) {
    const key = `${point.route_id}:${point.route_version}`;
    const group = pointsByVersion.get(key) ?? [];
    group.push(point);
    pointsByVersion.set(key, group);
  }
  const routes: Route[] = rows.routes.map((r) => ({
    id: r.id,
    displayNumber: r.display_number,
    code: r.subroute_id
      ? (subrouteCodes.get(r.subroute_id) ?? `SR-${formatSubrouteNumber(r.display_number)}`)
      : r.schedule_id
        ? `RT-${formatRouteDisplayNumber(r.display_number)}`
        : r.code,
    routeGroupId: r.route_group_id ?? undefined,
    subrouteId: r.subroute_id ?? undefined,
    scheduleId: r.schedule_id ?? undefined,
    name: r.name,
    status: r.status as RouteStatus,
    collaboratorId: r.collaborator_id ?? undefined,
    vehicleId: r.vehicle_id ?? undefined,
    version: r.version,
    startedAt: r.started_at ?? undefined,
    finishedAt: r.finished_at ?? undefined,
    scheduledFor: r.scheduled_for ?? undefined,
    scheduledAt: r.scheduled_at ?? undefined,
    archivedAt: r.archived_at ?? undefined,
    recurrence: (() => {
      const schedule = scheduleByRoute.get(r.id);
      return schedule
        ? {
            id: schedule.id,
            routeId: schedule.route_id,
            weekdays: schedule.weekdays,
            startsOn: schedule.starts_on,
            endsOn: schedule.ends_on ?? undefined,
            scheduledTime: schedule.scheduled_time.slice(0, 5),
            timeZone: schedule.time_zone,
            active: schedule.active,
          }
        : undefined;
    })(),
    points: (pointsByVersion.get(`${r.id}:${r.version}`) ?? [])
      .sort((a, b) => a.position - b.position)
      .map((p) => ({
        id: p.id,
        name: p.name,
        address: p.address,
        lat: p.lat ?? undefined,
        lng: p.lng ?? undefined,
      })),
  }));
  // Every row in route_events was accepted by mobile_push_events, so it is confirmed by the backend.
  const events: OpEvent[] = rows.events.map((e) => ({
    id: e.id,
    routeId: e.route_id,
    collaboratorId: e.collaborator_id,
    type: e.event_type as EventType,
    pointId: e.point_id ?? undefined,
    note: e.note ?? undefined,
    category: e.category ?? undefined,
    coords:
      e.lat != null && e.lng != null
        ? { lat: e.lat, lng: e.lng, acc: e.accuracy == null ? -1 : Math.ceil(e.accuracy) }
        : undefined,
    createdAt: e.occurred_at,
    sync: "confirmado",
    confirmedAt: e.received_at,
  }));
  const collaborators: Collaborator[] = rows.collaborators.map((c) => ({
    id: c.id,
    name: c.name,
    matricula: c.matricula,
    phone: c.phone,
    status: c.status === "ativo" ? "ativo" : "inativo",
    hasHistory:
      routes.some((r) => r.collaboratorId === c.id) ||
      events.some((e) => e.collaboratorId === c.id),
  }));
  const vehicles: Vehicle[] = rows.vehicles.map((v) => ({
    id: v.id,
    plate: formatPlate(v.plate),
    model: v.model,
    capacity: v.capacity,
    status: v.status as VehicleStatus,
    archivedAt: v.archived_at ?? undefined,
  }));
  const changes: ChangeRequest[] = rows.changes.map((c) => {
    const status = changeStatusFromDb[c.status] ?? "expirada";
    const history: ChangeRequest["history"] = [{ status: "transmitida", at: c.created_at }];
    if (status !== "transmitida" && c.responded_at) history.push({ status, at: c.responded_at });
    return {
      id: c.id,
      routeId: c.route_id,
      description: c.description,
      newPoints: asPoints(c.new_points),
      status,
      history,
      expiresAt: c.expires_at ?? undefined,
    };
  });
  return { collaborators, vehicles, routes, events, changes };
}

const messages: Record<string, string> = {
  forbidden: "Acesso administrativo não autorizado.",
  codigo_invalido: "Código de rota inválido.",
  nome_invalido: "Informe um nome de rota entre 2 e 120 caracteres.",
  pontos_invalidos:
    "Revise os pontos: nome, endereço, coordenadas válidas e identificadores únicos são obrigatórios.",
  codigo_duplicado: "Este código já pertence a outra rota.",
  rota_inexistente: "Rota não encontrada.",
  rota_arquivada: "Esta rota está arquivada. Restaure-a antes de editar ou atribuir.",
  veiculo_arquivado: "Este veículo está arquivado e não pode ser atribuído.",
  versao_desatualizada: "A rota foi alterada por outra pessoa. Recarregue e tente novamente.",
  rota_nao_editavel: "Esta execução já começou. Altere a sequência pelo acompanhamento da rota.",
  colaborador_indisponivel: "O colaborador precisa estar ativo.",
  veiculo_indisponivel: "O veículo escolhido não está disponível.",
  rota_sem_pontos: "A rota precisa de ao menos um ponto antes da atribuição.",
  dias_invalidos: "Selecione dias válidos para a periodicidade.",
  periodo_invalido: "A data final deve ser igual ou posterior à data inicial.",
  horario_invalido: "Informe um horário válido para a rota.",
  execucao_programada_nao_editavel:
    "Esta é uma execução gerada. Edite a definição da rota para alterar as próximas datas.",
};
export function operationErrorMessage(raw: string) {
  const key = Object.keys(messages).find((k) => raw.includes(k));
  return key ? messages[key]! : "Não foi possível concluir a operação. Tente novamente.";
}
