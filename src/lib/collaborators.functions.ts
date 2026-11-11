import { auditAccess } from "./access-audit.server";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireAdministrator } from "./account-security";
import {
  collaboratorInputSchema,
  mobileAccessConflict,
  mobileAccessInputSchema,
  mobileIdentity,
  mobilePasswordInputSchema,
} from "./mobile-access-rules";

/**
 * Dados compactos das atribuições permanentes. Não consulta as execuções
 * materializadas de cada dia, pois elas não são uma atribuição diferente.
 */
export const loadCollaboratorAssignments = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [groups, subroutes] = await Promise.all([
      context.supabase
        .from("route_groups")
        .select("id,name,collaborator_id,active,archived_at")
        .is("archived_at", null),
      context.supabase
        .from("route_subroutes")
        .select("id,route_group_id,name,collaborator_override_id,active,archived_at")
        .is("archived_at", null),
    ]);
    if (groups.error || subroutes.error) {
      throw new Error("INTERNAL: Não foi possível consultar as atribuições das sub-rotas.");
    }
    return { routeGroups: groups.data ?? [], subroutes: subroutes.data ?? [] };
  });

type AdminContext = { supabase: SupabaseClient<Database>; userId?: string };
type MobileCollaborator = { id: string; matricula: string; status: string };
type MobileProvisionResult =
  | { ok: true; matricula: string; message: string; temporaryPassword?: string }
  | { ok: false; matricula: string; message: string };

// Use a fresh UUID per account so credentials meet common Auth rules without sharing passwords.
function createTemporaryMobilePassword(): string {
  return `Rt!${crypto.randomUUID().replace(/-/g, "")}a9`;
}

function describeAuthCreationFailure(
  error: { code?: string | undefined; status?: number | undefined } | null,
) {
  const code =
    typeof error?.code === "string" && /^[a-z][a-z0-9_]{0,79}$/i.test(error.code)
      ? error.code
      : "unknown";
  const status = typeof error?.status === "number" ? error.status : undefined;

  if (code === "weak_password")
    return `A senha informada não atende à política atual do Auth (código ${code}). Escolha outra senha; nenhuma proteção foi desativada.`;
  if (code === "email_address_invalid")
    return `O Auth rejeitou o e-mail interno gerado para esta matrícula (código ${code}). Confira a configuração de Auth.`;
  if (code === "user_already_exists" || code === "email_exists")
    return `Já existe uma conta para esta matrícula, mas ela não foi localizada para vinculação (código ${code}).`;
  if (status === 401 || status === 403)
    return `O Auth recusou a credencial administrativa do servidor (HTTP ${status}; código ${code}).`;

  return `O Auth recusou a criação do acesso (código ${code}${status ? `; HTTP ${status}` : ""}). A política de senha permaneceu ativa.`;
}

async function generateNextMatricula(supabase: AdminContext["supabase"]): Promise<string | null> {
  const { data, error } = await supabase.from("collaborators").select("matricula");
  if (error) throw new Error("Não foi possível consultar as matrículas cadastradas.");

  const used = new Set((data ?? []).map((row) => row.matricula.toUpperCase()));
  for (let number = 1000; number <= 9999; number++) {
    const candidate = "OP-" + number;
    if (!used.has(candidate)) return candidate;
  }
  return null;
}

async function provisionCollaboratorAccess(
  context: AdminContext,
  collaborator: MobileCollaborator,
  resetPassword: boolean,
  customPassword?: string,
): Promise<MobileProvisionResult> {
  const failure = (message: string): MobileProvisionResult => ({
    ok: false,
    matricula: collaborator.matricula,
    message,
  });

  if (collaborator.status !== "ativo")
    return failure("Colaborador inativo: o acesso móvel não pode ser criado ou reposto.");

  let identity: ReturnType<typeof mobileIdentity>;
  try {
    identity = mobileIdentity(collaborator.matricula);
  } catch {
    return failure("A matrícula deste colaborador não segue o padrão OP-WXYZ.");
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const findUser = async () => {
    for (let page = 1; ; page++) {
      const { data: accounts, error: listError } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (listError) return { user: null, failed: true };
      const found = accounts.users.find((account) => account.email === identity.email);
      if (found) return { user: found, failed: false };
      if (accounts.users.length < 1000) return { user: null, failed: false };
    }
  };

  const lookup = await findUser();
  if (lookup.failed)
    return failure("Não foi possível consultar o acesso móvel no serviço de contas.");
  let user = lookup.user;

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

  let temporaryPassword: string | undefined;
  let createdNewUser = false;

  if (!user) {
    const password = customPassword ?? createTemporaryMobilePassword();
    if (!customPassword) temporaryPassword = password;
    const created = await supabaseAdmin.auth.admin.createUser({
      email: identity.email,
      password,
      email_confirm: true,
      user_metadata: { username: identity.username },
    });
    if (created.error)
      console.error("Mobile account creation rejected", {
        code: created.error.code,
        status: created.error.status,
      });
    user = created.data.user;
    createdNewUser = Boolean(user);

    if (!user) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, attempt * 200));
        const retry = await findUser();
        if (retry.failed)
          return failure(
            "Não foi possível confirmar o estado da conta no serviço Auth após a tentativa. " +
              describeAuthCreationFailure(created.error),
          );
        user = retry.user;
        if (user) break;
      }
    }
    if (!user) return failure(describeAuthCreationFailure(created.error));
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
    isAdmin: roles.data.some((row) => row.role === "admin"),
    collaboratorId: collaborator.id,
    userId: user.id,
    userLink: userLink.data?.collaborator_id ?? null,
    collaboratorUser: existingLink?.user_id ?? null,
  });
  if (conflict) return failure(conflict);

  // New accounts already received their temporary password in createUser. Existing
  // or unlinked accounts get a fresh one only when an administrator provisions access.
  if ((resetPassword || !existingLink) && !createdNewUser) {
    const password = customPassword ?? createTemporaryMobilePassword();
    if (!customPassword) temporaryPassword = password;
    const reset = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
    });
    if (context.userId)
      await auditAccess(
        context.userId,
        customPassword ? "mobile_password_manual" : "mobile_password_generated",
        user.id,
        collaborator.id,
        reset.error ? "failure" : "success",
        { phase: "password", password_changed: !reset.error },
      );
    if (reset.error)
      return failure(
        reset.error.code === "weak_password"
          ? customPassword
            ? "A senha escolhida não atende à política atual do Auth. Escolha outra senha; nenhuma proteção foi desativada."
            : "O Auth recusou a senha temporária pela política atual. Nenhuma proteção foi desativada."
          : customPassword
            ? "Não foi possível definir a senha escolhida. O acesso anterior foi mantido."
            : "Não foi possível definir a senha temporária. O vínculo não foi criado.",
      );
  }

  const linked = await context.supabase.rpc("admin_link_collaborator", {
    _user_id: user.id,
    _collaborator_id: collaborator.id,
  });
  if (linked.error) {
    const code =
      typeof linked.error.code === "string" && /^[0-9A-Z]{5}$/.test(linked.error.code)
        ? linked.error.code
        : "unknown";
    console.error("Mobile collaborator link rejected", { code });
    return failure(
      "O banco recusou o vínculo do acesso móvel (código " +
        code +
        "). Confira a matrícula e tente novamente; nenhum vínculo foi substituído.",
    );
  }

  if (context.userId && !existingLink)
    await auditAccess(
      context.userId,
      "mobile_access_created",
      user.id,
      collaborator.id,
      "success",
      { phase: "linked" },
    );
  return {
    ok: true,
    matricula: collaborator.matricula,
    message: "Acesso móvel pronto para a matrícula " + collaborator.matricula + ".",
    ...(temporaryPassword ? { temporaryPassword } : {}),
  };
}

export const listCollaborators = createServerFn({ method: "GET" })
  .middleware([requireAdministrator])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const [collaborators, routes, events, links] = await Promise.all([
      context.supabase.from("collaborators").select("id,name,matricula,phone,status").order("name"),
      context.supabase.from("routes").select("collaborator_id,status"),
      context.supabase.from("route_events").select("collaborator_id"),
      context.supabase.from("collaborator_accounts").select("collaborator_id"),
    ]);
    if (collaborators.error || routes.error || events.error || links.error)
      throw new Error("INTERNAL: Não foi possível consultar os colaboradores.");
    const mobileAccessIds = new Set((links.data ?? []).map((link) => link.collaborator_id));
    return (collaborators.data ?? []).map((collaborator) => ({
      ...collaborator,
      status: collaborator.status === "ativo" ? ("ativo" as const) : ("inativo" as const),
      hasHistory:
        events.data?.some((event) => event.collaborator_id === collaborator.id) === true ||
        routes.data?.some((route) => route.collaborator_id === collaborator.id) === true,
      mobileAccessReady: mobileAccessIds.has(collaborator.id),
    }));
  });

export const saveCollaborator = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => collaboratorInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");

    if (data.id) {
      const { data: current, error: currentError } = await context.supabase
        .from("collaborators")
        .select("id,matricula")
        .eq("id", data.id)
        .single();
      if (currentError || !current)
        return { ok: false as const, message: "Não foi possível consultar este cadastro." };
      if (data.matricula && current.matricula !== data.matricula)
        return {
          ok: false as const,
          message: "A matrícula é gerada no cadastro e não pode ser alterada.",
        };

      const result = await context.supabase
        .from("collaborators")
        .update({
          name: data.name,
          matricula: current.matricula,
          phone: data.phone,
          status: data.status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.id)
        .select("id")
        .single();
      if (result.error)
        return { ok: false as const, message: "Não foi possível atualizar o colaborador." };

      return {
        ok: true as const,
        matricula: current.matricula,
        accessProvisioned: null,
        message: "Cadastro atualizado. Gere ou reponha o acesso móvel na página Acessos.",
      };
    }

    const id = "c" + crypto.randomUUID();
    let saved: { id: string; matricula: string } | null = null;

    for (let attempt = 0; attempt < 10; attempt++) {
      let matricula: string | null;
      try {
        matricula = await generateNextMatricula(context.supabase);
      } catch {
        return {
          ok: false as const,
          message: "Não foi possível gerar uma matrícula a partir dos registros atuais.",
        };
      }
      if (!matricula)
        return {
          ok: false as const,
          message: "Todas as matrículas OP-1000 a OP-9999 já estão em uso.",
        };

      const result = await context.supabase
        .from("collaborators")
        .insert({
          id,
          name: data.name,
          matricula,
          phone: data.phone,
          status: data.status,
          updated_at: new Date().toISOString(),
        })
        .select("id,matricula")
        .single();
      if (!result.error) {
        saved = result.data;
        break;
      }
      if (result.error.code !== "23505")
        return { ok: false as const, message: "Não foi possível salvar o colaborador." };
    }

    if (!saved)
      return {
        ok: false as const,
        message: "Não foi possível reservar uma matrícula única. Tente salvar novamente.",
      };

    return {
      ok: true as const,
      matricula: saved.matricula,
      accessProvisioned: null,
      message:
        "Colaborador cadastrado com matrícula " +
        saved.matricula +
        ". Gere o acesso móvel na página Acessos.",
    };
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
    const { data: collaborator, error } = await context.supabase
      .from("collaborators")
      .select("id,matricula,status")
      .eq("id", data.collaboratorId)
      .single();
    if (error || !collaborator)
      return {
        ok: false as const,
        message: "Colaborador não encontrado no cadastro compartilhado.",
      };
    const result = await provisionCollaboratorAccess(context, collaborator, true);
    await auditAccess(
      context.userId,
      "mobile_password_generated",
      null,
      collaborator.id,
      result.ok ? "success" : "failure",
      { access_ready: result.ok },
    );
    return result;
  });

export const setMobileAccessPassword = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => mobilePasswordInputSchema.parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: collaborator, error } = await context.supabase
      .from("collaborators")
      .select("id,matricula,status")
      .eq("id", data.collaboratorId)
      .single();
    if (error || !collaborator)
      return {
        ok: false as const,
        matricula: "",
        message: "Colaborador não encontrado no cadastro compartilhado.",
      };
    const result = await provisionCollaboratorAccess(context, collaborator, true, data.password);
    await auditAccess(
      context.userId,
      "mobile_password_manual",
      null,
      collaborator.id,
      result.ok ? "success" : "failure",
      { access_ready: result.ok },
    );
    if (!result.ok) return result;
    return {
      ok: true as const,
      matricula: result.matricula,
      message: "Senha do acesso móvel definida para " + result.matricula + ".",
    };
  });
