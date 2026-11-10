import { describe, expect, it } from "vitest";
import { executionLabel, formatRouteDisplayNumber, routeCodeInput } from "@/lib/route-identifiers";

describe("Identificadores operacionais", () => {
  it("normaliza RT-001 para RT-0001", () => expect(routeCodeInput.parse("RT-001")).toBe("RT-0001"));
  it("aceita 9999 e rejeita zero e cinco algarismos", () => {
    expect(routeCodeInput.parse("9999")).toBe("RT-9999");
    for (const value of ["0000", "RT-10000", "SR-abcdef", "123456"]) expect(routeCodeInput.safeParse(value).success).toBe(false);
  });
  it("não trunca identificadores fora da faixa", () => {
    expect(formatRouteDisplayNumber(13)).toBe("0013");
    expect(formatRouteDisplayNumber(9999)).toBe("9999");
    expect(formatRouteDisplayNumber(10642)).toBe("—");
  });
  it("distingue execuções pela data mantendo o código da definição", () => {
    expect(executionLabel({ code: "SR-0001", displayNumber: 1, scheduledFor: "2026-11-10" })).toBe("SR-0001 · 0001 · 10/11/2026");
  });
});