import { z } from "zod";
import { formatPhone, formatPlate, isValidPhone, isValidPlate } from "./registration-rules";

const id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const date = z.string().datetime({ offset: true });
const point = z.object({ id, name: text(120), address: text(300) }).strict();
const route = z
  .object({
    id,
    code: text(40),
    name: text(120),
    points: z.array(point).min(1).max(200),
    status: z.enum([
      "rascunho",
      "disponivel",
      "atribuida",
      "em_andamento",
      "finalizada",
      "incompleta",
    ]),
    collaboratorId: id.optional(),
    vehicleId: id.optional(),
    startedAt: date.optional(),
    finishedAt: date.optional(),
    version: z.number().int().positive().max(2147483646),
  })
  .strict();
const changeStatus = z.enum([
  "criada",
  "transmitida",
  "recebida",
  "aplicada",
  "recusada",
  "expirada",
]);
export const workspaceSchema = z
  .object({
    collaborators: z
      .array(
        z
          .object({
            id,
            name: text(100),
            matricula: z
              .string()
              .trim()
              .toUpperCase()
              .regex(/^[A-Z]{2}-\d{3,5}$/),
            phone: z.string().max(20).refine(isValidPhone).transform(formatPhone),
            status: z.enum(["ativo", "inativo"]),
            hasHistory: z.boolean(),
          })
          .strict(),
      )
      .max(1000),
    vehicles: z
      .array(
        z
          .object({
            id,
            plate: z.string().max(9).refine(isValidPlate).transform(formatPlate),
            model: text(100),
            capacity: z.string().trim().max(50),
            status: z.enum(["disponivel", "em_uso", "manutencao", "inativo"]),
          })
          .strict(),
      )
      .max(1000),
    routes: z.array(route).max(1000),
    events: z
      .array(
        z
          .object({
            id,
            routeId: id,
            collaboratorId: id,
            type: z.enum(["inicio", "marcador", "ocorrencia", "localizacao", "finalizacao"]),
            pointId: id.optional(),
            note: z.string().trim().max(2000).optional(),
            category: text(100).optional(),
            coords: z
              .object({
                lat: z.number().finite().min(-90).max(90),
                lng: z.number().finite().min(-180).max(180),
                acc: z.number().finite().nonnegative().max(100000),
              })
              .strict()
              .optional(),
            createdAt: date,
            sync: z.enum(["local", "enviado", "confirmado", "falha"]),
            confirmedAt: date.optional(),
          })
          .strict(),
      )
      .max(10000),
    changes: z
      .array(
        z
          .object({
            id,
            routeId: id,
            description: text(2000),
            newPoints: z.array(point).min(1).max(200),
            status: changeStatus,
            history: z.array(z.object({ status: changeStatus, at: date }).strict()).max(20),
            seenByDevice: z.boolean().optional(),
            simulatedResponseSeconds: z
              .union([z.literal(0), z.literal(10), z.literal(30), z.literal(60)])
              .optional(),
            expiresAt: date.optional(),
          })
          .strict(),
      )
      .max(1000),
    mobile: z
      .object({
        online: z.boolean(),
        collaboratorId: id.optional(),
        locationPerm: z.enum(["nao_solicitada", "concedida", "negada", "indisponivel"]),
        lastRefreshAt: date.optional(),
        loadedRoutes: z.array(route).max(1000).optional(),
        simulateFailure: z.boolean().optional(),
      })
      .strict(),
  })
  .strict()
  .superRefine((state, ctx) => {
    for (const [key, rows] of Object.entries(state)) {
      if (!Array.isArray(rows)) continue;
      if (new Set(rows.map((row) => row.id)).size !== rows.length)
        ctx.addIssue({ code: "custom", path: [key], message: "Identificadores duplicados." });
    }
    const plates = state.vehicles.map((v) => v.plate);
    const registrations = state.collaborators.map((c) => c.matricula);
    if (
      new Set(plates).size !== plates.length ||
      new Set(registrations).size !== registrations.length
    )
      ctx.addIssue({ code: "custom", message: "Cadastros duplicados." });
    for (const r of [...state.routes, ...(state.mobile.loadedRoutes ?? [])]) {
      if (new Set(r.points.map((p) => p.id)).size !== r.points.length)
        ctx.addIssue({ code: "custom", message: "Pontos duplicados." });
      if (r.startedAt && r.finishedAt && r.finishedAt < r.startedAt)
        ctx.addIssue({ code: "custom", message: "Datas de execução inválidas." });
    }
  });
