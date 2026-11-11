import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { auditAccess } from "./access-audit.server";
import { emailSchema } from "./account-schema";
import { requireAdministrator, requireVerifiedAccount } from "./account-security";

export const readAccountAccess = createServerFn({ method: "GET" })
  .middleware([requireVerifiedAccount])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [role, factor, profile] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("account_mfa_satisfied"),
      context.supabase
        .from("profiles")
        .select("username, display_name")
        .eq("id", context.userId)
        .maybeSingle(),
    ]);
    if (role.error || factor.error || profile.error)
      throw new Error("INTERNAL: Não foi possível verificar o acesso.");
    await context.supabase.rpc("record_verified_access", { _logout: false });
    return {
      isAdmin: role.data === true,
      mfaRequired: factor.data !== true,
      username: profile.data?.display_name ?? profile.data?.username ?? "Minha conta",
    };
  });
export const listAccounts = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [profiles, roles, links, collaborators] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("id, username, display_name, created_at")
        .order("created_at"),
      context.supabase.from("user_roles").select("user_id, role"),
      context.supabase.from("collaborator_accounts").select("user_id, collaborator_id"),
      context.supabase
        .from("collaborators")
        .select("id, name, matricula, status, updated_at")
        .order("name"),
    ]);
    if (profiles.error || roles.error || links.error || collaborators.error)
      throw new Error("INTERNAL: Não foi possível consultar os acessos.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const authUsers: { id: string; email?: string; email_confirmed_at?: string }[] = [];
    for (let page = 1; ; page++) {
      const result = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (result.error) throw new Error("Não foi possível consultar as contas.");
      authUsers.push(...result.data.users);
      if (result.data.users.length < 1000) break;
    }
    const accounts = (profiles.data ?? []).map((profile) => ({
      ...profile,
      email: authUsers.find((u) => u.id === profile.id)?.email ?? "",
      invitedPending: !authUsers.find((u) => u.id === profile.id)?.email_confirmed_at,
      isAdmin:
        roles.data?.some((role) => role.user_id === profile.id && role.role === "admin") ?? false,
      collaboratorId:
        links.data?.find((link) => link.user_id === profile.id)?.collaborator_id ?? null,
    }));

    return {
      administrators: accounts.filter((account) => account.isAdmin),
      pendingAdminAccounts: accounts.filter(
        (account) =>
          !account.isAdmin && !account.collaboratorId && !/^op_[1-9]\d{3}$/.test(account.username),
      ),
      collaborators: (collaborators.data ?? []).map((collaborator) => ({
        ...collaborator,
        mobileAccessReady:
          links.data?.some((link) => link.collaborator_id === collaborator.id) ?? false,
      })),
    };
  });
export const setAdministrator = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z.object({ userId: z.string().uuid(), enabled: z.boolean() }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("set_account_admin", {
      _user_id: data.userId,
      _enabled: data.enabled,
    });
    if (error) throw new Error("AUTHORIZATION: Não foi possível alterar esta permissão.");
    return { ok: true };
  });
export const linkCollaborator = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z
      .object({ userId: z.string().uuid(), collaboratorId: z.string().min(1).max(40).nullable() })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("admin_link_collaborator", {
      _user_id: data.userId,
      _collaborator_id: data.collaboratorId as string,
    });
    if (error) throw new Error("AUTHORIZATION: Não foi possível alterar o vínculo.");
    return { ok: true };
  });

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Use ao menos 2 caracteres.")
  .max(60, "Use no máximo 60 caracteres.")
  .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), "Nome inválido.");
export const inviteAdministrator = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z.object({ displayName: displayNameSchema, email: emailSchema }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const origin = new URL(getRequest().url).origin;
    const username = "adm_" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    const invited = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      redirectTo: `${origin}/reset-password?invite=1`,
      data: { username, display_name: data.displayName },
    });
    if (invited.error || !invited.data.user) {
      await auditAccess(context.userId, "admin_invited", null, null, "failure", {
        phase: "invite",
      });
      return {
        ok: false as const,
        message:
          "Não foi possível enviar o convite. Verifique o e-mail informado ou tente novamente mais tarde.",
      };
    }
    const userId = invited.data.user.id;
    const { error } = await context.supabase.rpc("set_account_admin", {
      _user_id: userId,
      _enabled: true,
    });
    if (error) {
      const rollback = await supabaseAdmin.auth.admin.deleteUser(userId);
      await auditAccess(context.userId, "admin_invited", userId, null, "failure", {
        phase: "authorization",
        rollback: !rollback.error,
      });
      return {
        ok: false as const,
        message:
          "O convite foi cancelado porque não foi possível conceder o acesso administrativo. Tente novamente.",
      };
    }
    await auditAccess(context.userId, "admin_invited", userId, null, "success", { phase: "sent" });
    return {
      ok: true as const,
      message: `Convite enviado para ${data.email}. A pessoa definirá a própria senha pelo link recebido.`,
    };
  });
export const updateDisplayName = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) =>
    z.object({ userId: z.string().uuid(), displayName: displayNameSchema }).strict().parse(input),
  )
  .handler(async ({ context, data }) => {
    const target = await context.supabase.rpc("has_role", {
      _user_id: data.userId,
      _role: "admin",
    });
    if (target.error || target.data !== true)
      throw new Error("AUTHORIZATION: Somente nomes de administradores podem ser editados aqui.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("profiles")
      .update({ display_name: data.displayName })
      .eq("id", data.userId)
      .select("id")
      .maybeSingle();
    await auditAccess(
      context.userId,
      "admin_name_updated",
      data.userId,
      null,
      error || !row ? "failure" : "success",
    );
    if (error || !row) throw new Error("VALIDATION: Não foi possível atualizar o nome.");
    return { ok: true };
  });
