import { describe, expect, it } from "vitest";
import type { AppState } from "@/lib/store";
import { overviewIndicators } from "@/features/dashboard/overview-indicators";

describe("Panorama geral", () => {
  const state = {
    collaborators: [
      { id: "a", status: "ativo" },
      { id: "b", status: "ativo" },
      { id: "c", status: "inativo" },
      { id: "d", status: "ativo" },
    ],
    routes: [
      { id: "r1", status: "em_andamento", collaboratorId: "a" },
      { id: "r2", status: "finalizada", collaboratorId: "b" },
      { id: "r3", status: "atribuida", collaboratorId: "d" },
    ],
    events: [
      { routeId: "r1", type: "ocorrencia", sync: "enviado" },
      { routeId: "r1", type: "ocorrencia", sync: "confirmado" },
      { routeId: "r1", type: "ocorrencia", sync: "local" },
      { routeId: "r1", type: "marcador", sync: "enviado" },
      { routeId: "r2", type: "marcador", sync: "confirmado" },
      { routeId: "r3", type: "marcador", sync: "falha" },
    ],
    changes: [
      { routeId: "r1", status: "recebida" },
      { routeId: "r3", status: "transmitida" },
      { routeId: "r2", status: "aplicada" },
    ],
  } as unknown as Pick<AppState, "routes" | "collaborators" | "events" | "changes">;
  const stats = overviewIndicators(state);

  it("conta rotas em andamento", () => expect(stats.routesInProgress).toBe(1));
  it("exclui inativos e mantém disponível colaborador com rota histórica", () =>
    expect(stats.availableCollaborators).toBe(1));
  it("ignora ocorrências locais", () => expect(stats.incidents).toBe(2));
  it("conta rotas distintas pendentes, não quantidade de eventos", () =>
    expect(stats.routesPendingValidation).toBe(2));
  it("distingue marcadores confirmados, enviados e locais", () => {
    expect(stats.markersRegistered).toBe(2);
    expect(stats.markersConfirmed).toBe(1);
    expect(stats.markersAwaiting).toBe(1);
  });
});
