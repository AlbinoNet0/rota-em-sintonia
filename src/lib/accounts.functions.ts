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
export const listAccounts = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [profiles, roles, events, links, collaborators] = await Promise.all([
      context.supabase.from("profiles").select("id, username, created_at").order("created_at").limit(200),
      context.supabase.from("user_roles").select("user_id, role"),
      context.supabase.from("security_events").select("event, created_at").order("created_at", { ascending: false }).limit(30),
      context.supabase.from("collaborator_accounts").select("user_id, collaborator_id"),
      context.supabase.from("collaborators").select("id, name, matricula, status").order("name"),
    ]);
    if (profiles.error || roles.error || events.error || links.error || collaborators.error)
      throw new Error("INTERNAL: Não foi possível consultar os acessos.");

    const accounts = (profiles.data ?? []).map((profile) => ({
      ...profile,
      isAdmin: roles.data?.some((role) => role.user_id === profile.id && role.role === "admin") ?? false,
      collaboratorId: links.data?.find((link) => link.user_id === profile.id)?.collaborator_id ?? null,
    }));

    return {
      administrators: accounts.filter((account) => account.isAdmin),
      pendingAdminAccounts: accounts.filter(
        (account) =>
          !account.isAdmin &&
          !account.collaboratorId &&
          !/^op_[1-9]\d{3}$/.test(account.username),
      ),
      collaborators: (collaborators.data ?? []).map((collaborator) => ({
        ...collaborator,
        mobileAccessReady: links.data?.some((link) => link.collaborator_id === collaborator.id) ?? false,
      })),
      events: events.data ?? [],
    };
  });
export const setAdministrator = createServerFn({ method: "POST" }).middleware([requireAdministrator])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), enabled: z.boolean() }).strict().parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("set_account_admin", { _user_id: data.userId, _enabled: data.enabled });
    if (error) throw new Error("AUTHORIZATION: Não foi possível alterar esta permissão.");
    return { ok: true };
  });
export const linkCollaborator = createServerFn({ method: "POST" }).middleware([requireAdministrator])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), collaboratorId: z.string().min(1).max(40).nullable() }).strict().parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_link_collaborator", { _user_id: data.userId, _collaborator_id: data.collaboratorId as string });
    if (error) throw new Error("AUTHORIZATION: Não foi possível alterar o vínculo.");
    return { ok: true };
  });
