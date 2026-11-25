import { describe, expect, it } from "vitest";
import type { OpEvent, Route } from "@/lib/store";
import {
  formatOperationalDay,
  isDateInPeriod,
  isEventFromDay,
  isHistoricalEvent,
  isHistoricalRoute,
  isRouteFromDay,
  operationalDate,
  operationalToday,
  previousOperationalDay,
  routeOperationalDay,
} from "@/features/dashboard/operational-day";

describe("virada do dia da Visão geral para Relatórios", () => {
  const monday = "2026-11-09";
  const tuesday = "2026-11-10";
  const route = {
    id: "exec-monday",
    scheduledFor: monday,
    startedAt: "2026-11-09T12:00:00Z",
    finishedAt: "2026-11-09T13:30:00Z",
  } as Route;
  const occurrence = {
    id: "ev-monday",
    routeId: "exec-monday",
    collaboratorId: "col",
    type: "ocorrencia",
    createdAt: "2026-11-09T15:00:00Z",
    confirmedAt: "2026-11-10T10:00:00Z",
    sync: "confirmado",
  } as OpEvent;

  it("usa o fuso de São Luís, não o UTC nem o fuso do dispositivo", () => {
    expect(operationalDate("2026-11-10T01:00:00Z")).toBe(monday);
    expect(operationalDate("2026-11-10T03:00:00Z")).toBe(tuesday);
    expect(operationalToday(new Date("2026-11-10T01:00:00Z"))).toBe(monday);
    expect(formatOperationalDay(monday)).toBe("09/11/2026");
    expect(previousOperationalDay(tuesday)).toBe(monday);
    expect(previousOperationalDay("2027-01-01")).toBe("2026-12-31");
  });

  it("na segunda mostra ocorrência e execução; na terça transfere-as para Relatórios", () => {
    expect(isRouteFromDay(route, monday)).toBe(true);
    expect(isHistoricalRoute(route, monday)).toBe(false);
    expect(isEventFromDay(occurrence, monday)).toBe(true);
    expect(isHistoricalEvent(occurrence, monday)).toBe(false);

    expect(isRouteFromDay(route, tuesday)).toBe(false);
    expect(isHistoricalRoute(route, tuesday)).toBe(true);
    expect(isEventFromDay(occurrence, tuesday)).toBe(false);
    expect(isHistoricalEvent(occurrence, tuesday)).toBe(true);
  });

  it("sincronizar na terça não muda o dia da ocorrência da segunda", () => {
    expect(operationalDate(occurrence.createdAt)).toBe(monday);
    expect(operationalDate(occurrence.confirmedAt)).toBe(tuesday);
    expect(isHistoricalEvent(occurrence, tuesday)).toBe(true);
  });

  it("inclui cancelamentos sem início no histórico usando a data agendada", () => {
    const cancellation = {
      scheduledFor: monday,
      finishedAt: "2026-11-09T16:30:00Z",
      status: "incompleta",
    } as Route;
    expect(routeOperationalDay(cancellation)).toBe(monday);
    expect(isHistoricalRoute(cancellation, tuesday)).toBe(true);
  });

  it("evita confundir rotas futuras e modelos sem execução com histórico", () => {
    expect(isHistoricalRoute({ scheduledFor: "2026-11-11" } as Route, tuesday)).toBe(false);
    expect(isHistoricalRoute({} as Route, tuesday)).toBe(false);
    expect(isDateInPeriod(monday, "2026-11-07", monday)).toBe(true);
    expect(isDateInPeriod(monday, tuesday, "")).toBe(false);
  });
});
