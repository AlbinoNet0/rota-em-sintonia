import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireAdministrator } from "./account-security";
import { routeCodeInput } from "./route-identifiers";

const id = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const unitInput = z.object({
  id: id.nullable(),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(240),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  active: z.boolean(),
});

const routeGroupInput = z.object({
  id: id.nullable(),
  code: routeCodeInput.or(z.literal("")),
  name: z.string().trim().min(2).max(120),
});

const stopInput = z.object({
  id,
  unitId: id,
  arrivalTime: time.nullable(),
  departureTime: time.nullable(),
});

const subrouteInput = z
  .object({
    id: z.string().uuid().nullable(),
    routeGroupId: id,
    name: z.string().trim().min(2).max(120),
    weekdays: z.array(z.number().int().min(1).max(6)).min(1).max(6),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endsOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    active: z.boolean(),
    stops: z.array(stopInput).min(2).max(100),
  })
  .superRefine((value, ctx) => {
    if (new Set(value.weekdays).size !== value.weekdays.length) {
      ctx.addIssue({ code: "custom", path: ["weekdays"], message: "Remova dias repetidos." });
    }
    if (value.endsOn && value.endsOn < value.startsOn) {
      ctx.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "A data final deve ser igual ou posterior à inicial.",
      });
    }
    if (new Set(value.stops.map((stop) => stop.id)).size !== value.stops.length) {
      ctx.addIssue({
        code: "custom",
        path: ["stops"],
        message: "Cada parada precisa ter um identificador distinto.",
      });
    }
    value.stops.forEach((stop, index) => {
      const first = index === 0;
      const last = index === value.stops.length - 1;
      if (
        (first && (stop.arrivalTime !== null || !stop.departureTime)) ||
        (last && (!stop.arrivalTime || stop.departureTime !== null)) ||
        (!first && !last && (!stop.arrivalTime || !stop.departureTime))
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["stops", index],
          message:
            "Confira os horários: primeira unidade só tem saída, última só chegada e as intermediárias têm ambas.",
        });
      }
    });
  });

export const loadSubrouteAdminData = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [units, groups, subroutes, stops, collaborators, vehicles] = await Promise.all([
      context.supabase
        .from("units")
        .select("id,name,address,lat,lng,active,updated_at")
        .order("name"),
      context.supabase
        .from("route_groups")
        .select("id,code,name,collaborator_id,vehicle_id,active,archived_at,version")
        .is("archived_at", null)
        .order("code"),
      context.supabase
        .from("route_subroutes")
        .select(
          "id,code,route_group_id,name,weekdays,starts_on,ends_on,active,collaborator_override_id,archived_at,version",
        )
        .is("archived_at", null)
        .order("name"),
      context.supabase.from("route_subroute_stops").select("*").order("position"),
      context.supabase.from("collaborators").select("id,name,matricula,status").order("name"),
      context.supabase.from("vehicles").select("id,plate,model,status,archived_at").order("plate"),
    ]);
    const error =
      units.error ||
      groups.error ||
      subroutes.error ||
      stops.error ||
      collaborators.error ||
      vehicles.error;
    if (error) throw new Error("INTERNAL: Não foi possível carregar unidades e sub-rotas.");
    return {
      units: units.data ?? [],
      routeGroups: groups.data ?? [],
      subroutes: subroutes.data ?? [],
      stops: stops.data ?? [],
      collaborators: collaborators.data ?? [],
      vehicles: vehicles.data ?? [],
    };
  });

export const saveUnit = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => unitInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("admin_save_unit", {
      _id: data.id as string,
      _name: data.name,
      _address: data.address,
      _lat: data.lat,
      _lng: data.lng,
      _active: data.active,
    });
    if (error)
      return {
        ok: false as const,
        message: error.message.includes("unidade_invalida")
          ? "Revise nome, endereço e geolocalização."
          : "Não foi possível salvar a unidade.",
      };
    return { ok: true as const, unit: result as { id: string } };
  });

export const saveRouteGroup = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => routeGroupInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("admin_save_route_group", {
      _id: data.id as string,
      _code: data.code,
      _name: data.name,
    });
    if (error)
      return {
        ok: false as const,
        message: error.message.includes("codigo_duplicado")
          ? "Este identificador já pertence a outra rota."
          : "Não foi possível salvar a rota.",
      };
    return { ok: true as const, route: result as { id: string } };
  });

export const saveSubroute = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => subrouteInput.parse(input))
  .handler(async ({ context, data }) => {
    const { data: result, error } = await context.supabase.rpc("admin_save_subroute", {
      _id: data.id as string,
      _route_group_id: data.routeGroupId,
      _name: data.name,
      _weekdays: [...new Set(data.weekdays)].sort((a, b) => a - b),
      _starts_on: data.startsOn,
      _ends_on: data.endsOn as string,
      _active: data.active,
      _stops: data.stops,
    });
    if (error)
      return {
        ok: false as const,
        message: error.message.includes("paradas_subrota_invalidas")
          ? "Revise as unidades e os horários da sequência."
          : "Não foi possível salvar a sub-rota.",
      };
    // Rebuild the 14-day horizon only after an actual administrative write.
    const refresh = await context.supabase.rpc("admin_materialize_route_occurrences");
    if (refresh.error)
      console.error("Could not refresh route occurrences", { code: refresh.error.code });
    return {
      ok: true as const,
      subroute: result as { id: string },
      materializationPending: Boolean(refresh.error),
    };
  });

export const assignRouteGroup = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z
      .object({ routeGroupId: id, collaboratorId: id.nullable(), vehicleId: id.nullable() })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_assign_route_group", {
      _route_group_id: data.routeGroupId,
      _collaborator_id: data.collaboratorId as string,
      _vehicle_id: data.vehicleId as string,
    });
    if (error)
      return { ok: false as const, message: "Não foi possível atualizar a atribuição da rota." };
    // Rebuild the 14-day horizon only after an actual administrative write.
    const refresh = await context.supabase.rpc("admin_materialize_route_occurrences");
    if (refresh.error)
      console.error("Could not refresh route occurrences", { code: refresh.error.code });
    return { ok: true as const, materializationPending: Boolean(refresh.error) };
  });

export const assignSubroute = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z.object({ subrouteId: z.string().uuid(), collaboratorId: id.nullable() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_assign_subroute", {
      _subroute_id: data.subrouteId,
      _collaborator_id: data.collaboratorId as string,
    });
    if (error)
      return {
        ok: false as const,
        message: "Não foi possível atualizar a atribuição individual da sub-rota.",
      };
    // Rebuild the 14-day horizon only after an actual administrative write.
    const refresh = await context.supabase.rpc("admin_materialize_route_occurrences");
    if (refresh.error)
      console.error("Could not refresh route occurrences", { code: refresh.error.code });
    return { ok: true as const, materializationPending: Boolean(refresh.error) };
  });
