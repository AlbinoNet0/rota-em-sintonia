import { z } from "zod";

export const routeCodeInput = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^(?:RT-)?\d{1,4}$/)
  .refine((value) => Number(value.replace("RT-", "")) >= 1, "Use 0001 a 9999")
  .transform((value) => `RT-${value.replace("RT-", "").padStart(4, "0")}`);

export const subrouteCodeInput = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^(?:SR-)?\d{1,6}$/, "Use um código SR com até seis dígitos numéricos")
  .refine((value) => Number(value.replace("SR-", "")) >= 1, "Use 000001 a 999999")
  .transform((value) => `SR-${value.replace("SR-", "").padStart(6, "0")}`);

export function formatSubrouteNumber(value?: number) {
  return value != null && Number.isInteger(value) && value >= 1 && value <= 999999
    ? String(value).padStart(6, "0")
    : "—";
}

export function formatRouteDisplayNumber(value?: number) {
  return value != null && Number.isInteger(value) && value >= 1 && value <= 9999
    ? String(value).padStart(4, "0")
    : "—";
}

export function executionLabel(route: {
  code: string;
  displayNumber?: number | undefined;
  scheduledFor?: string | undefined;
}) {
  return `${route.code} · ${formatRouteDisplayNumber(route.displayNumber)}${route.scheduledFor ? ` · ${route.scheduledFor.split("-").reverse().join("/")}` : ""}`;
}
