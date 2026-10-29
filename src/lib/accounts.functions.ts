import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireAdministrator, requireVerifiedAccount } from "./account-security";

export const readAccountAccess = createServerFn({ method: "GET" }).middleware([requireVerifiedAccount]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const [role, factor, profile] = await Promise.all([
    context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    context.supabase.rpc("account_mfa_satisfied"),
    context.supabase.from("profiles").select("username").eq("id", context.userId).maybeSingle(),
  ]);
  if (role.error || factor.error || profile.error) throw new Error("INTERNAL: Não foi possível verificar o acesso.");
  return { isAdmin: role.data === true, mfaRequired: factor.data !== true, username: profile.data?.username ?? "Minha conta" };
});
export const listAccounts = createServerFn({ method: "GET" }).middleware([requireAdministrator]).handler(async ({ context }) => {
  setResponseHeader("Cache-Control", "no-store");
  const [profiles, roles, events] = await Promise.all([
    context.supabase.from("profiles").select("id, username, created_at").order("created_at").limit(200),
    context.supabase.from("user_roles").select("user_id, role"),
    context.supabase.from("security_events").select("event, created_at").order("created_at", { ascending: false }).limit(30),
  ]);
  if (profiles.error || roles.error || events.error) throw new Error("INTERNAL: Não foi possível consultar as contas.");
  return { accounts: (profiles.data ?? []).map((p) => ({ ...p, isAdmin: roles.data?.some((r) => r.user_id === p.id && r.role === "admin") ?? false })), events: events.data ?? [] };
});
export const setAdministrator = createServerFn({ method: "POST" }).middleware([requireAdministrator])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), enabled: z.boolean() }).strict().parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("set_account_admin", { _user_id: data.userId, _enabled: data.enabled });
    if (error) throw new Error("AUTHORIZATION: Não foi possível alterar esta permissão.");
    return { ok: true };
  });