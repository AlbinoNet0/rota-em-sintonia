import { describe, expect, it } from "vitest";
import {
  executionLabel,
  formatRouteDisplayNumber,
  formatSubrouteNumber,
  routeCodeInput,
  subrouteCodeInput,
} from "@/lib/route-identifiers";

describe("Identificadores operacionais", () => {
  it("aceita códigos SR de até seis algarismos e rejeita hashes", () => {
    expect(subrouteCodeInput.parse("SR-1")).toBe("SR-000001");
    expect(subrouteCodeInput.parse("SR-999999")).toBe("SR-999999");
    for (const code of ["SR-000000", "SR-1000000", "SR-a94b6", "SR-abcdef1234"]) {
      expect(subrouteCodeInput.safeParse(code).success).toBe(false);
    }
    expect(formatSubrouteNumber(13)).toBe("000013");
    expect(formatSubrouteNumber(1000000)).toBe("—");
  });
  it("normaliza RT-001 para RT-0001", () => expect(routeCodeInput.parse("RT-001")).toBe("RT-0001"));
  it("aceita 9999 e rejeita zero e cinco algarismos", () => {
    expect(routeCodeInput.parse("9999")).toBe("RT-9999");
    for (const value of ["0000", "RT-10000", "SR-abcdef", "123456"])
      expect(routeCodeInput.safeParse(value).success).toBe(false);
  });
  it("não trunca identificadores fora da faixa", () => {
    expect(formatRouteDisplayNumber(13)).toBe("0013");
    expect(formatRouteDisplayNumber(9999)).toBe("9999");
    expect(formatRouteDisplayNumber(10642)).toBe("—");
  });
  it("distingue execuções pela data mantendo o código da definição", () => {
    expect(executionLabel({ code: "SR-0001", displayNumber: 1, scheduledFor: "2026-11-10" })).toBe(
      "SR-0001 · 0001 · 10/11/2026",
    );
  });
});
