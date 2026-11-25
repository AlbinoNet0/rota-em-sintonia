import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useStore, type AppState } from "@/lib/store";
import {
  canAssignRoute,
  canEditRoute,
  canFinalize,
  canRecordEvent,
  canRespondChange,
  hasCollaboratorHistory,
} from "@/lib/operation-rules";

function fixture(): AppState {
  const route: AppState["routes"][number] = {
    id: "r1",
    code: "RT-1",
    name: "Rota",
    status: "atribuida",
    collaboratorId: "c1",
    version: 1,
    points: [{ id: "p1", name: "Base", address: "Rua 1" }],
  };
  return {
    collaborators: [
      { id: "c1", name: "Pessoa", matricula: "1", phone: "", status: "ativo", hasHistory: false },
      { id: "c2", name: "Outra", matricula: "2", phone: "", status: "inativo", hasHistory: false },
    ],
    vehicles: [{ id: "v1", plate: "ABC", model: "Van", capacity: "", status: "manutencao" }],
    routes: [route],
    events: [],
    changes: [],
    mobile: {
      online: false,
      collaboratorId: "c1",
      locationPerm: "nao_solicitada",
      loadedRoutes: [route],
    },
  };
}
const start = { routeId: "r1", collaboratorId: "c1", type: "inicio" as const };
function started(): AppState {
  const state = fixture();
  state.events.push({ ...start, id: "e1", createdAt: "2026-10-24T20:00:00Z", sync: "local" });
  return state;
}

describe("Operational safeguards", () => {
  it("allows offline starts only for previously loaded assigned routes", () => {
    const state = fixture();
    expect(canRecordEvent(state, start)).toBe(true);
    state.mobile.loadedRoutes = [];
    expect(canRecordEvent(state, start)).toBe(false);
  });
  it("rejects execution of another collaborator's route", () => {
    const state = fixture();
    const route = state.routes[0];
    if (!route) throw new Error("Fixture route missing");
    state.routes[0] = { ...route, collaboratorId: "c2" };
    expect(canRecordEvent(state, start)).toBe(false);
  });
  it("retains a local passage without permitting a duplicate", () => {
    const state = started();
    const marker = { ...start, type: "marcador" as const, pointId: "p1" };
    expect(canRecordEvent(state, marker)).toBe(true);
    state.events.push({ ...marker, id: "e2", createdAt: "2026-10-24T20:01:00Z", sync: "local" });
    expect(canRecordEvent(state, marker)).toBe(false);
  });
  it("requires location permission and never turns location into passage", () => {
    const state = started();
    const location = {
      ...start,
      type: "localizacao" as const,
      coords: { lat: -3, lng: -38, acc: 25 },
    };
    expect(canRecordEvent(state, location)).toBe(false);
    state.mobile.locationPerm = "concedida";
    expect(canRecordEvent(state, location)).toBe(true);
    state.events.push({ ...location, id: "e3", createdAt: "2026-10-24T20:02:00Z", sync: "local" });
    expect(canRecordEvent(state, { ...start, type: "marcador", pointId: "p1" })).toBe(true);
  });
  it("rejects definitive finalization offline and direct finalization events", () => {
    const state = started();
    expect(canFinalize(state, "r1")).toBe(false);
    state.mobile.online = true;
    expect(canFinalize(state, "r1")).toBe(true);
    expect(canRecordEvent(state, { ...start, type: "finalizacao" })).toBe(false);
  });
  it("requires online mobile confirmation for received changes", () => {
    const state = started();
    const route = state.routes[0];
    if (!route) throw new Error("Fixture route missing");
    state.routes[0] = { ...route, status: "em_andamento" };
    state.changes.push({
      id: "ch1",
      routeId: "r1",
      description: "Desvio",
      newPoints: [],
      status: "recebida",
      history: [],
    });
    expect(canRespondChange(state, "ch1")).toBe(false);
    state.mobile.online = true;
    expect(canRespondChange(state, "ch1")).toBe(true);
  });
  it("protects assignment and definition after a locally recorded start", () => {
    const state = fixture();
    expect(canEditRoute(state, "r1")).toBe(true);
    expect(canAssignRoute(state, "r1", "c1")).toBe(true);
    state.events = started().events;
    expect(canEditRoute(state, "r1")).toBe(false);
    expect(canAssignRoute(state, "r1", "c1")).toBe(false);
  });
  it("rejects inactive collaborators and unavailable vehicles", () => {
    const state = fixture();
    expect(canAssignRoute(state, "r1", "c2")).toBe(false);
    expect(canAssignRoute(state, "r1", "c1", "v1")).toBe(false);
  });
  it("preserves collaborators with historical route assignments", () => {
    expect(hasCollaboratorHistory(fixture(), "c1")).toBe(true);
    expect(hasCollaboratorHistory(fixture(), "c2")).toBe(false);
  });
});

describe("Simulated synchronization", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });
  it("expires an opted-in received change without altering cached definitions or local events", async () => {
    const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
    act(() => {
      result.current.loginMobile("c1");
    });
    const points = result.current.state.routes.find((r) => r.id === "r1")?.points ?? [];
    act(() => {
      result.current.addEvent({
        routeId: "r1",
        collaboratorId: "c1",
        type: "marcador",
        pointId: "p3",
      });
      result.current.createChange(
        "r1",
        "Expiração",
        [{ id: "new", name: "Novo", address: "Rua" }],
        10,
      );
    });
    const change = result.current.state.changes[0];
    if (!change) throw new Error("Missing change");
    act(() => {
      result.current.transmitChange(change.id);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(result.current.state.changes[0]?.status).toBe("recebida");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9999);
    });
    expect(result.current.state.changes[0]?.status).toBe("recebida");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(result.current.state.changes[0]?.status).toBe("expirada");
    act(() => {
      expect(result.current.respondChange(change.id, true)).toBe(false);
      result.current.expireChange(change.id);
    });
    expect(
      result.current.state.changes[0]?.history.filter((h) => h.status === "expirada"),
    ).toHaveLength(1);
    expect(result.current.state.routes.find((r) => r.id === "r1")?.points).toEqual(points);
    expect(result.current.state.mobile.loadedRoutes?.find((r) => r.id === "r1")?.points).toEqual(
      points,
    );
    expect(result.current.state.events.find((e) => e.pointId === "p3")?.sync).toBe("local");
  });
  it("does not expire by default and keeps a confirmed request applied after its timer", async () => {
    const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
    act(() => {
      result.current.loginMobile("c1");
      result.current.createChange("r1", "Sem prazo", [{ id: "new", name: "Novo", address: "Rua" }]);
    });
    const change = result.current.state.changes[0];
    if (!change) throw new Error("Missing change");
    act(() => {
      result.current.transmitChange(change.id);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61500);
    });
    expect(result.current.state.changes[0]?.status).toBe("recebida");
    act(() => {
      result.current.expireChange(change.id);
      result.current.createChange(
        "r1",
        "Com prazo",
        [{ id: "new", name: "Novo", address: "Rua" }],
        10,
      );
    });
    const next = result.current.state.changes[1];
    if (!next) throw new Error("Missing next change");
    act(() => {
      result.current.transmitChange(next.id);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    act(() => {
      expect(result.current.respondChange(next.id, true)).toBe(true);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(result.current.state.changes[1]?.status).toBe("aplicada");
    expect(result.current.state.routes.find((r) => r.id === "r1")?.version).toBe(2);
  });
  it("does not silently replace cached definitions during event synchronization", async () => {
    const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
    act(() => {
      result.current.loginMobile("c1");
    });
    const route = result.current.state.routes.find((item) => item.id === "r2");
    if (!route) throw new Error("Seed route missing");
    act(() => {
      result.current.upsertRoute({
        ...route,
        points: [{ id: "new", name: "Novo", address: "Rua nova" }],
      });
    });
    act(() => {
      result.current.addEvent({ routeId: "r2", collaboratorId: "c1", type: "inicio" });
    });
    await act(async () => {
      const request = result.current.syncPending();
      await vi.advanceTimersByTimeAsync(1600);
      await request;
    });
    expect(
      result.current.state.mobile.loadedRoutes
        ?.find((item) => item.id === "r2")
        ?.points.map((item) => item.id),
    ).toEqual(["p6", "p7", "p8"]);
    expect(
      result.current.state.routes.find((item) => item.id === "r2")?.points.map((item) => item.id),
    ).toEqual(["new"]);
  });
  it("keeps a route open on confirmation failure and confirms the retry without a ghost pending event", async () => {
    const { result } = renderHook(() => useStore(), { wrapper: StoreProvider });
    act(() => {
      result.current.loginMobile("c1");
      result.current.setMobile({ simulateFailure: true });
    });
    await act(async () => {
      const request = result.current.finalizeRoute("r1");
      await vi.advanceTimersByTimeAsync(1600);
      expect(await request).toBe(false);
    });
    expect(result.current.state.routes.find((item) => item.id === "r1")?.status).toBe(
      "em_andamento",
    );
    act(() => {
      result.current.setMobile({ simulateFailure: false });
    });
    await act(async () => {
      const request = result.current.finalizeRoute("r1");
      await vi.advanceTimersByTimeAsync(1600);
      expect(await request).toBe(true);
    });
    expect(result.current.state.routes.find((item) => item.id === "r1")?.status).toBe("finalizada");
    expect(
      result.current.state.events
        .filter((item) => item.routeId === "r1" && item.type === "finalizacao")
        .map((item) => item.sync),
    ).toEqual(["confirmado"]);
  });
});
