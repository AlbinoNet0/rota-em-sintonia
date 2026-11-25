import type { OpEvent, Route } from "@/lib/store";

export const OPERATIONAL_TIME_ZONE = "America/Fortaleza";

/** Data operacional em São Luís, independentemente do fuso do navegador. */
export function operationalDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const instant = typeof value === "string" ? new Date(value) : value;
  if (!Number.isFinite(instant.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: OPERATIONAL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const piece = (type: string) => parts.find((part) => part.type === type)?.value;
  const year = piece("year");
  const month = piece("month");
  const day = piece("day");
  return year && month && day ? `${year}-${month}-${day}` : null;
}

export function operationalToday(now: Date = new Date()): string {
  return operationalDate(now) ?? now.toISOString().slice(0, 10);
}

/** O dia agendado prevalece; uma rota avulsa usa o início/fim registrado. */
export function routeOperationalDay(
  route: Pick<Route, "scheduledFor" | "startedAt" | "finishedAt">,
): string | null {
  return route.scheduledFor ?? operationalDate(route.startedAt ?? route.finishedAt);
}

export function isRouteFromDay(route: Route, day: string): boolean {
  return routeOperationalDay(route) === day;
}

export function isHistoricalRoute(route: Route, today: string): boolean {
  const date = routeOperationalDay(route);
  return date != null && date < today;
}

export function isEventFromDay(event: OpEvent, day: string): boolean {
  return operationalDate(event.createdAt) === day;
}

export function isHistoricalEvent(event: OpEvent, today: string): boolean {
  const day = operationalDate(event.createdAt);
  return day != null && day < today;
}

export function isDateInPeriod(day: string | null, from: string, until: string): boolean {
  return day != null && (!from || day >= from) && (!until || day <= until);
}

/** Último dia encerrado, usado como limite máximo dos filtros de histórico. */
export function previousOperationalDay(today: string): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function formatOperationalDay(day: string | null): string {
  return day ? day.split("-").reverse().join("/") : "Data não registrada";
}

/** Data e horário mostrados no mesmo fuso da operação, inclusive em CSVs. */
export function formatOperationalDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: OPERATIONAL_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instant);
}
