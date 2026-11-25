import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  canAssignRoute,
  canEditRoute,
  canFinalize,
  canRecordEvent,
  canRespondChange,
  expireDueChanges,
  hasCollaboratorHistory,
} from "./operation-rules";

export type CollabStatus = "ativo" | "inativo";
export interface Collaborator {
  id: string;
  name: string;
  matricula: string;
  phone: string;
  status: CollabStatus;
  hasHistory: boolean;
}
export type VehicleStatus = "disponivel" | "em_uso" | "manutencao" | "inativo";
export interface Vehicle {
  id: string;
  plate: string;
  model: string;
  capacity: string;
  status: VehicleStatus;
  archivedAt?: string | undefined;
}
export interface Point {
  id: string;
  name: string;
  address: string;
  lat?: number | undefined;
  lng?: number | undefined;
}
export type RouteStatus =
  "rascunho" | "disponivel" | "atribuida" | "em_andamento" | "finalizada" | "incompleta";
export interface Route {
  id: string;
  code: string;
  name: string;
  points: Point[];
  status: RouteStatus;
  displayNumber?: number | undefined;
  collaboratorId?: string | undefined;
  vehicleId?: string | undefined;
  startedAt?: string | undefined;
  finishedAt?: string | undefined;
  version: number;
  archivedAt?: string | undefined;
  scheduledFor?: string | undefined;
  scheduledAt?: string | undefined;
  recurrence?: RouteRecurrence | undefined;
  routeGroupId?: string | undefined;
  subrouteId?: string | undefined;
  scheduleId?: string | undefined;
}
export interface RouteRecurrence {
  id: string;
  routeId: string;
  weekdays: number[];
  startsOn: string;
  endsOn?: string | undefined;
  scheduledTime: string;
  timeZone: string;
  active: boolean;
}
export type SyncState = "local" | "enviado" | "confirmado" | "falha";
export type EventType =
  | "inicio"
  | "marcador"
  | "ocorrencia"
  | "localizacao"
  | "finalizacao"
  | "chegada_unidade"
  | "saida_unidade";
export interface OpEvent {
  id: string;
  routeId: string;
  collaboratorId: string;
  type: EventType;
  pointId?: string | undefined;
  note?: string | undefined;
  category?: string | undefined;
  coords?: { lat: number; lng: number; acc: number } | undefined;
  createdAt: string;
  sync: SyncState;
  confirmedAt?: string | undefined;
}
export type ChangeStatus =
  "criada" | "transmitida" | "recebida" | "aplicada" | "recusada" | "expirada";
export interface ChangeRequest {
  id: string;
  routeId: string;
  description: string;
  newPoints: Point[];
  status: ChangeStatus;
  history: { status: ChangeStatus; at: string }[];
  seenByDevice?: boolean | undefined;
  simulatedResponseSeconds?: number | undefined;
  expiresAt?: string | undefined;
}
export type LocationPerm = "nao_solicitada" | "concedida" | "negada" | "indisponivel";
export interface MobileState {
  online: boolean;
  collaboratorId?: string | undefined;
  locationPerm: LocationPerm;
  lastRefreshAt?: string | undefined;
  loadedRoutes?: Route[] | undefined;
  simulateFailure?: boolean | undefined;
}

export interface AppState {
  collaborators: Collaborator[];
  vehicles: Vehicle[];
  routes: Route[];
  events: OpEvent[];
  changes: ChangeRequest[];
  mobile: MobileState;
}

const t = (minAgo: number) => new Date(Date.now() - minAgo * 60000).toISOString();
const uid = () => Math.random().toString(36).slice(2, 10);

const P = (id: string, name: string, address: string): Point => ({ id, name, address });

function seed(): AppState {
  return {
    collaborators: [
      {
        id: "c1",
        name: "Marina Alves",
        matricula: "OP-1042",
        phone: "(00) 90000-1042",
        status: "ativo",
        hasHistory: true,
      },
      {
        id: "c2",
        name: "Rafael Souza",
        matricula: "OP-1057",
        phone: "(00) 90000-1057",
        status: "ativo",
        hasHistory: true,
      },
      {
        id: "c3",
        name: "Joana Ribeiro",
        matricula: "OP-1063",
        phone: "(00) 90000-1063",
        status: "ativo",
        hasHistory: false,
      },
      {
        id: "c4",
        name: "Carlos Mendes",
        matricula: "OP-0988",
        phone: "(00) 90000-0988",
        status: "inativo",
        hasHistory: true,
      },
    ],
    vehicles: [
      {
        id: "v1",
        plate: "ABC-1D23",
        model: "Furgão Modelo A",
        capacity: "1.200 kg",
        status: "em_uso",
      },
      {
        id: "v2",
        plate: "DEF-4G56",
        model: "Van Modelo B",
        capacity: "900 kg",
        status: "disponivel",
      },
      {
        id: "v3",
        plate: "GHI-7J89",
        model: "Utilitário Modelo C",
        capacity: "600 kg",
        status: "manutencao",
      },
      {
        id: "v4",
        plate: "KLM-0N12",
        model: "Furgão Modelo A",
        capacity: "1.200 kg",
        status: "disponivel",
      },
    ],
    routes: [
      {
        id: "r1",
        displayNumber: 1,
        code: "RT-101",
        name: "Circuito Centro",
        status: "em_andamento",
        collaboratorId: "c1",
        vehicleId: "v1",
        startedAt: t(95),
        version: 1,
        points: [
          P("p1", "Unidade Central", "Av. Principal, 100"),
          P("p2", "Posto Norte", "Rua das Acácias, 45"),
          P("p3", "Unidade Mercado", "Praça do Mercado, 12"),
          P("p4", "Posto Leste", "Rua Sete, 300"),
          P("p5", "Retorno à Base", "Av. Principal, 100"),
        ],
      },
      {
        id: "r2",
        displayNumber: 2,
        code: "RT-102",
        name: "Circuito Bairros Sul",
        status: "atribuida",
        collaboratorId: "c1",
        vehicleId: "v4",
        version: 1,
        points: [
          P("p6", "Unidade Sul", "Rua do Porto, 8"),
          P("p7", "Posto Jardim", "Av. das Flores, 210"),
          P("p8", "Unidade Vila Nova", "Rua Dois, 77"),
        ],
      },
      {
        id: "r3",
        displayNumber: 3,
        code: "RT-103",
        name: "Linha Industrial",
        status: "atribuida",
        collaboratorId: "c2",
        vehicleId: "v2",
        version: 1,
        points: [
          P("p9", "Distrito Industrial A", "Rodovia Km 4"),
          P("p10", "Distrito Industrial B", "Rodovia Km 9"),
        ],
      },
      {
        id: "r4",
        displayNumber: 4,
        code: "RT-104",
        name: "Rota Hospitalar",
        status: "disponivel",
        version: 1,
        points: [
          P("p11", "Unidade Saúde 1", "Rua Esperança, 5"),
          P("p12", "Unidade Saúde 2", "Av. Vida, 90"),
        ],
      },
      {
        id: "r5",
        displayNumber: 5,
        code: "RT-099",
        name: "Circuito Oeste",
        status: "finalizada",
        collaboratorId: "c2",
        vehicleId: "v2",
        startedAt: t(60 * 26),
        finishedAt: t(60 * 23),
        version: 2,
        points: [
          P("p13", "Posto Oeste", "Rua Oeste, 1"),
          P("p14", "Unidade Lago", "Av. do Lago, 40"),
        ],
      },
      {
        id: "r6",
        displayNumber: 6,
        code: "RT-098",
        name: "Circuito Serra",
        status: "incompleta",
        collaboratorId: "c4",
        vehicleId: "v3",
        startedAt: t(60 * 50),
        version: 1,
        points: [
          P("p15", "Posto Serra", "Estrada da Serra, Km 2"),
          P("p16", "Unidade Mirante", "Rua Alta, 9"),
        ],
      },
    ],
    events: [
      {
        id: "e1",
        routeId: "r1",
        collaboratorId: "c1",
        type: "inicio",
        createdAt: t(95),
        sync: "confirmado",
        confirmedAt: t(94),
      },
      {
        id: "e2",
        routeId: "r1",
        collaboratorId: "c1",
        type: "marcador",
        pointId: "p1",
        createdAt: t(90),
        sync: "confirmado",
        confirmedAt: t(89),
      },
      {
        id: "e3",
        routeId: "r1",
        collaboratorId: "c1",
        type: "marcador",
        pointId: "p2",
        createdAt: t(55),
        sync: "confirmado",
        confirmedAt: t(54),
      },
      {
        id: "e4",
        routeId: "r1",
        collaboratorId: "c1",
        type: "ocorrencia",
        category: "Acesso bloqueado",
        note: "Rua parcialmente interditada; desvio de 5 quadras.",
        createdAt: t(40),
        sync: "enviado",
      },
      {
        id: "e5",
        routeId: "r5",
        collaboratorId: "c2",
        type: "inicio",
        createdAt: t(60 * 26),
        sync: "confirmado",
        confirmedAt: t(60 * 26),
      },
      {
        id: "e6",
        routeId: "r5",
        collaboratorId: "c2",
        type: "marcador",
        pointId: "p13",
        createdAt: t(60 * 25),
        sync: "confirmado",
        confirmedAt: t(60 * 25),
      },
      {
        id: "e7",
        routeId: "r5",
        collaboratorId: "c2",
        type: "marcador",
        pointId: "p14",
        createdAt: t(60 * 24),
        sync: "confirmado",
        confirmedAt: t(60 * 24),
      },
      {
        id: "e8",
        routeId: "r5",
        collaboratorId: "c2",
        type: "finalizacao",
        createdAt: t(60 * 23),
        sync: "confirmado",
        confirmedAt: t(60 * 23),
      },
      {
        id: "e9",
        routeId: "r6",
        collaboratorId: "c4",
        type: "inicio",
        createdAt: t(60 * 50),
        sync: "confirmado",
        confirmedAt: t(60 * 50),
      },
      {
        id: "e10",
        routeId: "r6",
        collaboratorId: "c4",
        type: "marcador",
        pointId: "p15",
        createdAt: t(60 * 49),
        sync: "confirmado",
        confirmedAt: t(60 * 49),
      },
    ],
    changes: [],
    mobile: { online: true, locationPerm: "nao_solicitada", lastRefreshAt: t(5) },
  };
}

const KEY = "sgr-demo-v1";

function normalizeRouteDisplayNumbers(state: AppState): AppState {
  const used = new Set<number>();
  let nextNumber = 1;
  const routes = state.routes.map((route) => {
    let displayNumber = route.displayNumber;
    if (
      displayNumber == null ||
      !Number.isInteger(displayNumber) ||
      displayNumber < 1 ||
      displayNumber > 999999 ||
      used.has(displayNumber)
    ) {
      while (used.has(nextNumber)) nextNumber++;
      displayNumber = nextNumber++;
    }
    used.add(displayNumber);
    return { ...route, displayNumber };
  });
  return { ...state, routes };
}

interface Ctx {
  state: AppState;
  hydrated: boolean;
  replaceCollaborators: (collaborators: Collaborator[]) => void;
  upsertCollaborator: (c: Omit<Collaborator, "id" | "hasHistory"> & { id?: string }) => void;
  toggleCollaborator: (id: string) => void;
  deleteCollaborator: (id: string) => void;
  upsertVehicle: (v: Omit<Vehicle, "id"> & { id?: string }) => void;
  upsertRoute: (r: Partial<Route> & { code: string; name: string; points: Point[] }) => string;
  assignRoute: (routeId: string, collaboratorId?: string, vehicleId?: string) => boolean;
  createChange: (
    routeId: string,
    description: string,
    newPoints: Point[],
    simulatedResponseSeconds?: number,
  ) => void;
  transmitChange: (id: string) => boolean;
  expireChange: (id: string) => void;
  respondChange: (id: string, accept: boolean) => boolean;
  setMobile: (m: Partial<MobileState>) => void;
  loginMobile: (collaboratorId: string) => boolean;
  refreshMobile: () => boolean;
  addEvent: (e: Omit<OpEvent, "id" | "createdAt" | "sync">) => boolean;
  syncPending: () => Promise<{ ok: number; fail: number }>;
  finalizeRoute: (routeId: string) => Promise<boolean>;
  reset: () => void;
  replaceState: (next: AppState) => void;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(seed);
  const [hydrated, setHydrated] = useState(false);
  const ref = useRef(state);
  const syncing = useRef(false);
  const finalizing = useRef(false);
  ref.current = state;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setState(normalizeRouteDisplayNumbers(JSON.parse(raw) as AppState));
    } catch {
      /* ignore */
    }
    setHydrated(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue)
        setState(normalizeRouteDisplayNumbers(JSON.parse(e.newValue) as AppState));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    if (hydrated) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, hydrated]);

  const upd = useCallback((fn: (s: AppState) => AppState) => {
    const next = fn(ref.current);
    ref.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    if (!state.mobile.online) return;
    const pending = state.changes.filter(
      (c) =>
        c.status === "transmitida" &&
        state.routes.some(
          (r) => r.id === c.routeId && r.collaboratorId === state.mobile.collaboratorId,
        ),
    );
    if (!pending.length) return;
    const tm = setTimeout(
      () =>
        upd((s) => ({
          ...s,
          changes: s.changes.map((c) =>
            c.status === "transmitida" &&
            s.mobile.online &&
            s.routes.some((r) => r.id === c.routeId && r.collaboratorId === s.mobile.collaboratorId)
              ? {
                  ...c,
                  status: "recebida",
                  ...(c.simulatedResponseSeconds
                    ? {
                        expiresAt: new Date(
                          Date.now() + c.simulatedResponseSeconds * 1000,
                        ).toISOString(),
                      }
                    : {}),
                  history: [...c.history, { status: "recebida", at: new Date().toISOString() }],
                }
              : c,
          ),
        })),
      1500,
    );
    return () => clearTimeout(tm);
  }, [state.mobile.online, state.mobile.collaboratorId, state.changes, state.routes, upd]);

  useEffect(() => {
    if (!hydrated) return;
    const deadlines = state.changes
      .filter((c) => c.status === "recebida" && c.expiresAt)
      .map((c) => Date.parse(c.expiresAt ?? ""))
      .filter(Number.isFinite);
    if (!deadlines.length) return;
    const timer = setTimeout(
      () => upd((s) => expireDueChanges(s, Date.now())),
      Math.max(0, Math.min(...deadlines) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [state.changes, hydrated, upd]);

  const replaceCollaborators = useCallback(
    (collaborators: Collaborator[]) => upd((s) => ({ ...s, collaborators })),
    [upd],
  );

  const ctx: Ctx = {
    state,
    hydrated,
    replaceCollaborators,
    replaceState: (next) => upd(() => next),
    upsertCollaborator: (c) =>
      upd((s) =>
        c.id
          ? {
              ...s,
              collaborators: s.collaborators.map((x) =>
                x.id === c.id ? ({ ...x, ...c } as Collaborator) : x,
              ),
            }
          : {
              ...s,
              collaborators: [...s.collaborators, { ...c, id: "c" + uid(), hasHistory: false }],
            },
      ),
    toggleCollaborator: (id) =>
      upd((s) => ({
        ...s,
        collaborators: s.collaborators.map((x) =>
          x.id === id ? { ...x, status: x.status === "ativo" ? "inativo" : "ativo" } : x,
        ),
      })),
    deleteCollaborator: (id) =>
      upd((s) =>
        hasCollaboratorHistory(s, id)
          ? s
          : { ...s, collaborators: s.collaborators.filter((x) => x.id !== id) },
      ),
    upsertVehicle: (v) =>
      upd((s) =>
        v.id
          ? {
              ...s,
              vehicles: s.vehicles.map((x) => (x.id === v.id ? ({ ...x, ...v } as Vehicle) : x)),
            }
          : { ...s, vehicles: [...s.vehicles, { ...v, id: "v" + uid() }] },
      ),
    upsertRoute: (r) => {
      const id = r.id ?? "r" + uid();
      upd((s) =>
        r.id
          ? {
              ...s,
              routes: s.routes.map((x) =>
                x.id === r.id && canEditRoute(s, x.id) ? { ...x, ...r, version: x.version + 1 } : x,
              ),
            }
          : {
              ...s,
              routes: [
                ...s.routes,
                {
                  status: "disponivel",
                  version: 1,
                  ...r,
                  id,
                  displayNumber:
                    Math.max(0, ...s.routes.map((route) => route.displayNumber ?? 0)) + 1,
                } as Route,
              ],
            },
      );
      return id;
    },
    assignRoute: (routeId, collaboratorId, vehicleId) => {
      if (!canAssignRoute(ref.current, routeId, collaboratorId, vehicleId)) return false;
      upd((s) => ({
        ...s,
        routes: s.routes.map((r) =>
          r.id === routeId
            ? {
                ...r,
                collaboratorId,
                vehicleId,
                status: collaboratorId ? "atribuida" : "disponivel",
              }
            : r,
        ),
      }));
      return true;
    },
    createChange: (routeId, description, newPoints, simulatedResponseSeconds) =>
      upd((s) =>
        !s.routes.some((r) => r.id === routeId && r.status === "em_andamento") ||
        !description.trim() ||
        !newPoints.length ||
        s.changes.some(
          (c) => c.routeId === routeId && ["criada", "transmitida", "recebida"].includes(c.status),
        )
          ? s
          : {
              ...s,
              changes: [
                ...s.changes,
                {
                  id: "ch" + uid(),
                  routeId,
                  description,
                  newPoints,
                  ...(simulatedResponseSeconds && [10, 30, 60].includes(simulatedResponseSeconds)
                    ? { simulatedResponseSeconds }
                    : {}),
                  status: "criada",
                  history: [{ status: "criada", at: new Date().toISOString() }],
                },
              ],
            },
      ),
    transmitChange: (id) => {
      if (!ref.current.changes.some((c) => c.id === id && c.status === "criada")) return false;
      upd((s) => ({
        ...s,
        changes: s.changes.map((c) =>
          c.id === id
            ? {
                ...c,
                status: "transmitida",
                history: [...c.history, { status: "transmitida", at: new Date().toISOString() }],
              }
            : c,
        ),
      }));
      return true;
    },
    expireChange: (id) =>
      upd((s) => ({
        ...s,
        changes: s.changes.map((c) =>
          c.id === id && ["criada", "transmitida", "recebida"].includes(c.status)
            ? {
                ...c,
                status: "expirada",
                history: [...c.history, { status: "expirada", at: new Date().toISOString() }],
              }
            : c,
        ),
      })),
    respondChange: (id, accept) => {
      upd((s) => expireDueChanges(s, Date.now()));
      if (!canRespondChange(ref.current, id, Date.now())) return false;
      upd((s) => {
        const ch = s.changes.find((c) => c.id === id);
        if (!ch || !canRespondChange(s, id, Date.now())) return s;
        const st: ChangeStatus = accept ? "aplicada" : "recusada";
        return {
          ...s,
          changes: s.changes.map((c) =>
            c.id === id
              ? {
                  ...c,
                  status: st,
                  seenByDevice: true,
                  history: [...c.history, { status: st, at: new Date().toISOString() }],
                }
              : c,
          ),
          routes: accept
            ? s.routes.map((r) =>
                r.id === ch.routeId ? { ...r, points: ch.newPoints, version: r.version + 1 } : r,
              )
            : s.routes,
          mobile: accept
            ? {
                ...s.mobile,
                loadedRoutes: s.mobile.loadedRoutes?.map((r) =>
                  r.id === ch.routeId ? { ...r, points: ch.newPoints, version: r.version + 1 } : r,
                ),
              }
            : s.mobile,
        };
      });
      return true;
    },
    setMobile: (m) => upd((s) => ({ ...s, mobile: { ...s.mobile, ...m } })),
    loginMobile: (collaboratorId) => {
      const s = ref.current;
      if (
        !s.mobile.online ||
        !s.collaborators.some((c) => c.id === collaboratorId && c.status === "ativo")
      )
        return false;
      upd((current) => ({
        ...current,
        mobile: {
          ...current.mobile,
          collaboratorId,
          loadedRoutes: current.routes.filter((r) => r.collaboratorId === collaboratorId),
          lastRefreshAt: new Date().toISOString(),
        },
      }));
      return true;
    },
    refreshMobile: () => {
      const s = ref.current;
      if (!s.mobile.online || !s.mobile.collaboratorId) return false;
      upd((current) => ({
        ...current,
        mobile: {
          ...current.mobile,
          loadedRoutes: current.routes.filter(
            (r) => r.collaboratorId === current.mobile.collaboratorId,
          ),
          lastRefreshAt: new Date().toISOString(),
        },
      }));
      return true;
    },
    addEvent: (e) => {
      if (!canRecordEvent(ref.current, e)) return false;
      upd((s) => ({
        ...s,
        events: [
          ...s.events,
          { ...e, id: "e" + uid(), createdAt: new Date().toISOString(), sync: "local" },
        ],
      }));
      return true;
    },
    syncPending: async () => {
      const ids = ref.current.events
        .filter(
          (e) =>
            e.collaboratorId === ref.current.mobile.collaboratorId &&
            e.type !== "finalizacao" &&
            (e.sync === "local" || e.sync === "falha" || e.sync === "enviado"),
        )
        .map((e) => e.id);
      if (syncing.current || !ids.length || !ref.current.mobile.online) return { ok: 0, fail: 0 };
      syncing.current = true;
      upd((s) => ({
        ...s,
        events: s.events.map((e) => (ids.includes(e.id) ? { ...e, sync: "enviado" } : e)),
      }));
      await new Promise((r) => setTimeout(r, 1600));
      const results = Object.fromEntries(
        ids.map((id) => [id, ref.current.mobile.online && !ref.current.mobile.simulateFailure]),
      );
      const ok = Object.values(results).filter(Boolean).length;
      upd((s) => {
        const now = new Date().toISOString();
        const events = s.events.map((e) =>
          ids.includes(e.id)
            ? {
                ...e,
                sync: (results[e.id] ? "confirmado" : "falha") as SyncState,
                confirmedAt: results[e.id] ? now : undefined,
              }
            : e,
        );
        const routes = s.routes.map((r) => {
          const startOk = events.find(
            (e) =>
              e.routeId === r.id &&
              e.type === "inicio" &&
              e.sync === "confirmado" &&
              ids.includes(e.id),
          );
          return startOk && r.status === "atribuida"
            ? { ...r, status: "em_andamento" as RouteStatus, startedAt: startOk.createdAt }
            : r;
        });
        return {
          ...s,
          events,
          routes,
          mobile: {
            ...s.mobile,
            loadedRoutes: s.mobile.loadedRoutes?.map((r) => {
              const central = routes.find((item) => item.id === r.id);
              return central
                ? {
                    ...r,
                    status: central.status,
                    startedAt: central.startedAt,
                    finishedAt: central.finishedAt,
                  }
                : r;
            }),
          },
        };
      });
      syncing.current = false;
      return { ok, fail: ids.length - ok };
    },
    finalizeRoute: async (routeId) => {
      const s0 = ref.current;
      const collaboratorId = s0.mobile.collaboratorId;
      if (!collaboratorId || finalizing.current || !canFinalize(s0, routeId)) return false;
      finalizing.current = true;
      const previous = s0.events.find(
        (e) =>
          e.routeId === routeId &&
          e.collaboratorId === collaboratorId &&
          e.type === "finalizacao" &&
          e.sync === "falha",
      );
      const id = previous?.id ?? "e" + uid();
      upd((s) => ({
        ...s,
        events: previous
          ? s.events.map((e) =>
              e.id === id ? { ...e, sync: "enviado", createdAt: new Date().toISOString() } : e,
            )
          : [
              ...s.events,
              {
                id,
                routeId,
                collaboratorId,
                type: "finalizacao",
                createdAt: new Date().toISOString(),
                sync: "enviado",
              },
            ],
      }));
      await new Promise((r) => setTimeout(r, 1600));
      if (!canFinalize(ref.current, routeId) || ref.current.mobile.simulateFailure) {
        upd((s) => ({
          ...s,
          events: s.events.map((e) => (e.id === id ? { ...e, sync: "falha" } : e)),
        }));
        finalizing.current = false;
        return false;
      }
      const now = new Date().toISOString();
      upd((s) => ({
        ...s,
        events: s.events.map((e) =>
          e.id === id ? { ...e, sync: "confirmado", confirmedAt: now } : e,
        ),
        routes: s.routes.map((r) =>
          r.id === routeId ? { ...r, status: "finalizada", finishedAt: now } : r,
        ),
        mobile: {
          ...s.mobile,
          loadedRoutes: s.mobile.loadedRoutes?.map((r) =>
            r.id === routeId ? { ...r, status: "finalizada", finishedAt: now } : r,
          ),
        },
      }));
      finalizing.current = false;
      return true;
    },
    reset: () => {
      localStorage.removeItem(KEY);
      upd(() => seed());
    },
  };

  return <StoreCtx.Provider value={ctx}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("StoreProvider ausente");
  return c;
}

export const fmtTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtDateTime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
export const fmtDuration = (a?: string, b?: string) => {
  if (!a || !b) return "—";
  const m = Math.round((+new Date(b) - +new Date(a)) / 60000);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}min`;
};
export const newPointId = () => "p" + uid();
