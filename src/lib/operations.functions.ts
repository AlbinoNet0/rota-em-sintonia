import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireAdministrator } from "./account-security";
import { mapOperations, operationErrorMessage } from "./operations-mapping";
import { routeCodeInput } from "./route-identifiers";
import type { OpEvent } from "./store";

const id = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const pointSchema = z.object({
  id,
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().min(1).max(200),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
const routePointSchema = pointSchema.extend({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export const routeInputSchema = z.object({
  id: id.optional(),
  code: routeCodeInput,
  name: z.string().trim().min(2).max(120),
  points: z.array(routePointSchema).min(1).max(100),
  expectedVersion: z.number().int().positive().optional(),
});
export const routeScheduleInputSchema = z.object({
  routeId: id,
  active: z.boolean(),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  scheduledTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
export const assignInputSchema = z.object({
  routeId: id,
  collaboratorId: id.nullable(),
  vehicleId: id.nullable(),
});
export const vehicleInputSchema = z.object({
  id: id.optional(),
  plate: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/, "Placa inválida"),
  model: z.string().trim().min(1).max(80),
  capacity: z.string().trim().max(40),
  status: z.enum(["disponivel", "em_uso", "manutencao", "inativo"]),
});
export const changeInputSchema = z.object({
  routeId: id,
  description: z.string().trim().min(1).max(500),
  points: z.array(pointSchema).min(1).max(100),
  expiresInSeconds: z.number().int().min(0).max(86400),
});

/**
 * PostgREST aplica limite padrão de 1000 linhas. É necessário percorrer
 * as páginas para manter as ocorrências antigas acessíveis nos Relatórios
 * e não perder os eventos mais recentes da Visão geral.
 */
async function allPages<T>(
  first: { data: T[] | null; error: { message: string } | null },
  loadPage: (
    from: number,
    to: number,
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  if (first.error) throw new Error("INTERNAL: Não foi possível consultar os dados operacionais.");
  const size = 1000;
  const collected = [...(first.data ?? [])];
  if (collected.length < size) return collected;
  for (let offset = size; ; offset += size) {
    const next = await loadPage(offset, offset + size - 1);
    if (next.error)
      throw new Error(
        "INTERNAL: Não foi possível consultar todas as páginas de dados operacionais.",
      );
    const rows = next.data ?? [];
    collected.push(...rows);
    if (rows.length < size) break;
  }
  return collected;
}

export const loadOperations = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const s = context.supabase;
    const [c, v, r, p, e, ch, schedules, subrouteDefs] = await Promise.all([
      s.from("collaborators").select("id,name,matricula,phone,status").order("name"),
      s.from("vehicles").select("id,plate,model,capacity,status,archived_at").order("plate"),
      s
        .from("routes")
        .select(
          "id,display_number,code,name,status,collaborator_id,vehicle_id,version,started_at,finished_at,scheduled_for,scheduled_at,archived_at,route_group_id,subroute_id,schedule_id",
        )
        .order("display_number")
        .order("id"),
      s
        .from("route_points")
        .select("id,route_id,route_version,position,name,address,lat,lng")
        .order("route_id")
        .order("route_version")
        .order("position")
        .order("id"),
      s
        .from("route_events")
        .select(
          "id,route_id,collaborator_id,event_type,point_id,note,category,lat,lng,accuracy,occurred_at,received_at",
        )
        .neq("event_type", "localizacao")
        .order("occurred_at")
        .order("id"),
      s
        .from("route_changes")
        .select("id,route_id,description,new_points,status,expires_at,created_at,responded_at")
        .order("created_at"),
      s
        .from("route_schedules")
        .select("id,route_id,weekdays,starts_on,ends_on,scheduled_time,time_zone,active"),
      s.from("route_subroutes").select("id,code"),
    ]);
    const err =
      c.error ||
      v.error ||
      r.error ||
      p.error ||
      e.error ||
      ch.error ||
      schedules.error ||
      subrouteDefs.error;
    if (err) throw new Error("INTERNAL: Não foi possível consultar a base operacional.");
    const [routeRows, pointRows, eventRows] = await Promise.all([
      allPages(
        r,
        async (from, to) =>
          await s
            .from("routes")
            .select(
              "id,display_number,code,name,status,collaborator_id,vehicle_id,version,started_at,finished_at,scheduled_for,scheduled_at,archived_at,route_group_id,subroute_id,schedule_id",
            )
            .order("display_number")
            .order("id")
            .range(from, to),
      ),
      allPages(
        p,
        async (from, to) =>
          await s
            .from("route_points")
            .select("id,route_id,route_version,position,name,address,lat,lng")
            .order("route_id")
            .order("route_version")
            .order("position")
            .order("id")
            .range(from, to),
      ),
      allPages(
        e,
        async (from, to) =>
          await s
            .from("route_events")
            .select(
              "id,route_id,collaborator_id,event_type,point_id,note,category,lat,lng,accuracy,occurred_at,received_at",
            )
            .neq("event_type", "localizacao")
            .order("occurred_at")
            .order("id")
            .range(from, to),
      ),
    ]);
    return mapOperations({
      collaborators: c.data ?? [],
      vehicles: v.data ?? [],
      routes: routeRows,
      points: pointRows,
      schedules: schedules.data ?? [],
      events: eventRows,
      changes: ch.data ?? [],
      subroutes: subrouteDefs.data ?? [],
    });
  });

const routeTrackPageSize = 1000;
const routeTrackMaximumDurationMs = 8 * 60 * 60 * 1000;

export const loadRouteTrack = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => z.object({ routeId: id }).parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: route, error: routeError } = await context.supabase
      .from("routes")
      .select("status,started_at,finished_at")
      .eq("id", data.routeId)
      .maybeSingle();
    if (routeError || !route) {
      throw new Error("INTERNAL: Não foi possível consultar a execução da rota.");
    }
    if (route.status !== "finalizada" || !route.started_at || !route.finished_at) return [];

    const duration = Date.parse(route.finished_at) - Date.parse(route.started_at);
    const durationIsInvalid =
      !Number.isFinite(duration) || duration < 0 || duration > routeTrackMaximumDurationMs;
    if (durationIsInvalid) return [];

    const events: OpEvent[] = [];
    for (let offset = 0; ; offset += routeTrackPageSize) {
      const { data: page, error } = await context.supabase
        .from("route_events")
        .select("id,route_id,collaborator_id,point_id,lat,lng,accuracy,occurred_at,received_at")
        .eq("route_id", data.routeId)
        .eq("event_type", "localizacao")
        .order("occurred_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + routeTrackPageSize - 1);
      if (error) throw new Error("INTERNAL: Não foi possível carregar as posições GPS da rota.");

      const rows = page ?? [];
      events.push(
        ...rows.flatMap((event) => {
          if (event.lat == null || event.lng == null) return [];
          return [
            {
              id: event.id,
              routeId: event.route_id,
              collaboratorId: event.collaborator_id,
              type: "localizacao" as const,
              pointId: event.point_id ?? undefined,
              coords: {
                lat: event.lat,
                lng: event.lng,
                acc: event.accuracy == null ? -1 : Math.ceil(event.accuracy),
              },
              createdAt: event.occurred_at,
              sync: "confirmado" as const,
              confirmedAt: event.received_at,
            },
          ];
        }),
      );
      if (rows.length < routeTrackPageSize) break;
    }
    return events;
  });

export const saveRoute = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => routeInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("admin_save_route", {
      _id: data.id ?? (null as unknown as string),
      _code: data.code,
      _name: data.name,
      _points: data.points,
      _expected_version: data.expectedVersion ?? (null as unknown as number),
    });
    if (error) return { ok: false as const, message: operationErrorMessage(error.message) };
    return { ok: true as const, route: result as { id: string; version: number } };
  });

export const saveRouteSchedule = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => routeScheduleInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_save_route_schedule", {
      _route_id: data.routeId,
      _active: data.active,
      _weekdays: data.weekdays,
      _starts_on: data.startsOn,
      _ends_on: data.endsOn as string,
      _scheduled_time: data.scheduledTime,
    });
    if (error) return { ok: false as const, message: operationErrorMessage(error.message) };
    // Scheduling is a write concern; never materialize while fetching a dashboard.
    const refresh = await context.supabase.rpc("admin_materialize_route_occurrences");
    if (refresh.error) {
      console.error("Could not refresh scheduled route occurrences", { code: refresh.error.code });
    }
    return { ok: true as const, materializationPending: Boolean(refresh.error) };
  });

export const assignRoute = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => assignInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_assign_route", {
      _route_id: data.routeId,
      _collaborator_id: data.collaboratorId as string,
      _vehicle_id: data.vehicleId as string,
    });
    if (error) return { ok: false as const, message: operationErrorMessage(error.message) };
    return { ok: true as const };
  });

export const setRouteArchived = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => z.object({ routeId: id, archived: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_set_route_archived", {
      _route_id: data.routeId,
      _archived: data.archived,
    });
    if (error) return { ok: false as const, message: operationErrorMessage(error.message) };
    return { ok: true as const };
  });

export const setVehicleArchived = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z.object({ vehicleId: id, archived: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_set_vehicle_archived", {
      _vehicle_id: data.vehicleId,
      _archived: data.archived,
    });
    if (error) return { ok: false as const, message: operationErrorMessage(error.message) };
    return { ok: true as const };
  });

export const saveVehicle = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => vehicleInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const plate = data.plate.replace("-", "");
    const row = {
      plate,
      model: data.model,
      capacity: data.capacity,
      status: data.status,
      updated_at: new Date().toISOString(),
    };
    const result = data.id
      ? await context.supabase.from("vehicles").update(row).eq("id", data.id).select("id").single()
      : await context.supabase
          .from("vehicles")
          .insert({ id: "v" + crypto.randomUUID().replace(/-/g, ""), ...row })
          .select("id")
          .single();
    if (result.error)
      return {
        ok: false as const,
        message:
          result.error.code === "23505"
            ? "Placa já cadastrada."
            : "Não foi possível salvar o veículo.",
      };
    return { ok: true as const };
  });

export const createRouteChange = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => changeInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const s = context.supabase;
    const { data: route, error } = await s
      .from("routes")
      .select("id,status,version,archived_at")
      .eq("id", data.routeId)
      .single();
    if (error || !route) return { ok: false as const, message: "Rota não encontrada." };
    if (route.archived_at)
      return {
        ok: false as const,
        message: "Esta rota está arquivada. Restaure-a antes de solicitar alterações.",
      };
    if (route.status !== "em_andamento")
      return {
        ok: false as const,
        message: "Somente rotas em andamento recebem solicitações de alteração.",
      };
    const open = await s
      .from("route_changes")
      .select("id")
      .eq("route_id", route.id)
      .in("status", ["pendente", "recebida"]);
    if (open.error)
      return { ok: false as const, message: "Não foi possível verificar solicitações abertas." };
    if (open.data.length)
      return { ok: false as const, message: "Já existe uma solicitação aguardando o aplicativo." };
    const inserted = await s.from("route_changes").insert({
      route_id: route.id,
      base_version: route.version,
      description: data.description,
      new_points: data.points.map(({ id, name, address }) => ({ id, name, address })),
      expires_at: data.expiresInSeconds
        ? new Date(Date.now() + data.expiresInSeconds * 1000).toISOString()
        : null,
      created_by: context.userId,
    });
    if (inserted.error)
      return { ok: false as const, message: "Não foi possível registrar a solicitação." };
    return { ok: true as const };
  });

export const closeRouteChange = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => z.object({ changeId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const result = await context.supabase
      .from("route_changes")
      .update({ status: "expirada", responded_at: new Date().toISOString() })
      .eq("id", data.changeId)
      .in("status", ["pendente", "recebida"])
      .select("id");
    if (result.error || !result.data.length)
      return { ok: false as const, message: "A solicitação já foi respondida ou encerrada." };
    return { ok: true as const };
  });
