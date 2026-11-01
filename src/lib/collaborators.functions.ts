import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireAdministrator } from "./account-security";
import {
  collaboratorInputSchema,
  INITIAL_MOBILE_PASSWORD,
  mobileAccessConflict,
  mobileAccessInputSchema,
  mobileIdentity,
} from "./mobile-access-rules";

export const listCollaborators = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [collaborators, routes, events] = await Promise.all([
      context.supabase.from("collaborators").select("id,name,matricula,phone,status").order("name"),
      context.supabase.from("routes").select("collaborator_id,status"),
      context.supabase.from("route_events").select("collaborator_id"),
    ]);
    if (collaborators.error || routes.error || events.error)
      throw new Error("INTERNAL: Não foi possível consultar os colaboradores.");
    return (collaborators.data ?? []).map((c) => ({
      ...c,
      status: c.status === "ativo" ? ("ativo" as const) : ("inativo" as const),
      hasHistory:
        events.data?.some((e) => e.collaborator_id === c.id) === true ||
        routes.data?.some((r) => r.collaborator_id === c.id) === true,
    }));
  });

export const saveCollaborator = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => collaboratorInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    if (data.id) {
      const [current, link] = await Promise.all([
        context.supabase.from("collaborators").select("matricula").eq("id", data.id).single(),
        context.supabase
          .from("collaborator_accounts")
          .select("user_id")
          .eq("collaborator_id", data.id)
          .maybeSingle(),
      ]);
      if (current.error || link.error)
        return { ok: false as const, message: "Não foi possível consultar este cadastro." };
      if (link.data && current.data.matricula !== data.matricula)
        return {
          ok: false as const,
          message:
            "Remova explicitamente o vínculo em Acessos de contas antes de alterar a matrícula.",
        };
    }
    const record = {
      ...data,
      id: data.id ?? `c${crypto.randomUUID()}`,
      updated_at: new Date().toISOString(),
    };
    const result = data.id
      ? await context.supabase
          .from("collaborators")
          .update(record)
          .eq("id", data.id)
          .select("id")
          .single()
      : await context.supabase.from("collaborators").insert(record).select("id").single();
    if (result.error)
      return {
        ok: false as const,
        message:
          result.error.code === "23505"
            ? "Matrícula já cadastrada."
            : "Não foi possível salvar o colaborador.",
      };
    return { ok: true as const };
  });

export const removeCollaborator = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => mobileAccessInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    const result = await context.supabase
      .from("collaborators")
      .delete()
      .eq("id", data.collaboratorId)
      .select("id")
      .single();
    if (result.error)
      return {
        ok: false as const,
        message: "Cadastro não removido. Preserve rotas e histórico desativando o colaborador.",
      };
    return { ok: true as const };
  });

export const provisionMobileAccess = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => mobileAccessInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const failure = (message: string) => ({ ok: false as const, message });
    const { data: collaborator, error } = await context.supabase
      .from("collaborators")
      .select("id,matricula,status")
      .eq("id", data.collaboratorId)
      .single();
    if (error || !collaborator)
      return failure("Colaborador não encontrado no cadastro compartilhado.");
    if (collaborator.status !== "ativo")
      return failure("Colaborador inativo: o acesso móvel não pode ser criado ou reposto.");
    const identity = mobileIdentity(collaborator.matricula);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const findUser = async () => {
      for (let page = 1; ; page++) {
        const { data: accounts, error: listError } = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (listError) throw new Error("INTERNAL: Não foi possível consultar o acesso móvel.");
        const found = accounts.users.find((u) => u.email === identity.email);
        if (found) return found;
        if (accounts.users.length < 1000) return null;
      }
    };
    let user = await findUser();
    const { data: existingLink, error: linkError } = await context.supabase
      .from("collaborator_accounts")
      .select("user_id")
      .eq("collaborator_id", collaborator.id)
      .maybeSingle();
    if (linkError) return failure("Não foi possível verificar o vínculo atual.");
    if (existingLink && existingLink.user_id !== user?.id)
      return failure(
        "Este colaborador já possui outra conta vinculada. Nenhum vínculo foi substituído.",
      );
    if (!user) {
      const created = await supabaseAdmin.auth.admin.createUser({
        email: identity.email,
        password: INITIAL_MOBILE_PASSWORD,
        email_confirm: true,
        user_metadata: { username: identity.username },
      });
      if (created.error)
        console.error("Mobile account creation rejected", {
          code: created.error.code,
          status: created.error.status,
        });
      user = created.data.user;
      if (!user) user = await findUser();
      if (!user)
        return failure(
          created.error?.code === "weak_password"
            ? "O serviço de contas recusou a senha inicial exigida pelo produto. O acesso não foi criado e nenhuma proteção de senha foi desativada."
            : "O serviço de contas não aceitou a criação do acesso móvel. Nenhuma proteção de senha foi desativada.",
        );
    }
    const [roles, userLink] = await Promise.all([
      supabaseAdmin.from("user_roles").select("role").eq("user_id", user.id),
      context.supabase
        .from("collaborator_accounts")
        .select("collaborator_id")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);
    if (roles.error || userLink.error)
      return failure("Não foi possível verificar as permissões desta conta.");
    const conflict = mobileAccessConflict({
      status: collaborator.status,
      isAdmin: roles.data.some((r) => r.role === "admin"),
      collaboratorId: collaborator.id,
      userId: user.id,
      userLink: userLink.data?.collaborator_id ?? null,
      collaboratorUser: existingLink?.user_id ?? null,
    });
    if (conflict) return failure(conflict);
    const reset = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password: INITIAL_MOBILE_PASSWORD,
      email_confirm: true,
    });
    if (reset.error)
      return failure(
        reset.error.code === "weak_password"
          ? "O Auth recusou a senha inicial configurada. O vínculo não foi criado e a política de senha permaneceu intacta."
          : "Não foi possível definir a senha inicial. O vínculo não foi criado.",
      );
    const linked = await context.supabase.rpc("admin_link_collaborator", {
      _user_id: user.id,
      _collaborator_id: collaborator.id,
    });
    if (linked.error)
      return failure(
        "Vínculo não realizado: confira se o colaborador continua ativo e se não há outra conta vinculada. Nenhum vínculo foi substituído.",
      );
    return {
      ok: true as const,
      matricula: collaborator.matricula,
      message: "Acesso móvel pronto. Entre com a matrícula cadastrada e a senha inicial indicada.",
    };
  });
