import { z } from "zod";

const point = z.object({ id: z.string(), name: z.string(), address: z.string() });
const route = z.object({
  id: z.string(), code: z.string(), name: z.string(), points: z.array(point),
  status: z.enum(["rascunho", "disponivel", "atribuida", "em_andamento", "finalizada", "incompleta"]),
  collaboratorId: z.string().optional(), vehicleId: z.string().optional(), startedAt: z.string().optional(), finishedAt: z.string().optional(), version: z.number().int().positive(),
});
const changeStatus = z.enum(["criada", "transmitida", "recebida", "aplicada", "recusada", "expirada"]);
export const workspaceSchema = z.object({
  collaborators: z.array(z.object({ id: z.string(), name: z.string(), matricula: z.string(), phone: z.string(), status: z.enum(["ativo", "inativo"]), hasHistory: z.boolean() })),
  vehicles: z.array(z.object({ id: z.string(), plate: z.string(), model: z.string(), capacity: z.string(), status: z.enum(["disponivel", "em_uso", "manutencao", "inativo"]) })),
  routes: z.array(route),
  events: z.array(z.object({ id: z.string(), routeId: z.string(), collaboratorId: z.string(), type: z.enum(["inicio", "marcador", "ocorrencia", "localizacao", "finalizacao"]), pointId: z.string().optional(), note: z.string().optional(), category: z.string().optional(), coords: z.object({ lat: z.number(), lng: z.number(), acc: z.number() }).optional(), createdAt: z.string(), sync: z.enum(["local", "enviado", "confirmado", "falha"]), confirmedAt: z.string().optional() })),
  changes: z.array(z.object({ id: z.string(), routeId: z.string(), description: z.string(), newPoints: z.array(point), status: changeStatus, history: z.array(z.object({ status: changeStatus, at: z.string() })), seenByDevice: z.boolean().optional(), simulatedResponseSeconds: z.number().optional(), expiresAt: z.string().optional() })),
  mobile: z.object({ online: z.boolean(), collaboratorId: z.string().optional(), locationPerm: z.enum(["nao_solicitada", "concedida", "negada", "indisponivel"]), lastRefreshAt: z.string().optional(), loadedRoutes: z.array(route).optional(), simulateFailure: z.boolean().optional() }),
});