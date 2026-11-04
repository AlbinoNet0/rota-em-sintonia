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
} from "./mobile-access-rules";

type AdminContext = { supabase: SupabaseClient<Database> };
type MobileCollaborator = { id: string; matricula: string; status: string };
type MobileProvisionResult =
  | { ok: true; matricula: string; message: string; temporaryPassword?: string }
  | { ok: false; matricula: string; message: string };

// Use a fresh UUID per account so credentials meet common Auth rules without sharing passwords.
function createTemporaryMobilePassword(): string {
  return `Rt!${crypto.randomUUID().replace(/-/g, "")}a9`;
}

function describeAuthCreationFailure(error: { code?: string; status?: number } | null) {
  const code =
    typeof error?.code === "string" && /^[a-z][a-z0-9_]{0,79}$/i.test(error.code)
      ? error.code
      : "unknown";
  const status = typeof error?.status === "number" ? error.status : undefined;

  if (code === "weak_password")
    return `O Auth recusou a senha temporária pela política atual (código ${code}). Nenhuma proteção de senha foi desativada.`;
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
    return failure("Este colaborador já possui outra conta vinculada. Nenhum vínculo foi substituído.");

  let temporaryPassword: string | undefined;
  let createdNewUser = false;

  if (!user) {
    temporaryPassword = createTemporaryMobilePassword();
    const created = await supabaseAdmin.auth.admin.createUser({
      email: identity.email,
      password: temporaryPassword,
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
    temporaryPassword = createTemporaryMobilePassword();
    const reset = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      password: temporaryPassword,
      email_confirm: true,
    });
    if (reset.error)
      return failure(
        reset.error.code === "weak_password"
          ? "O Auth recusou a senha temporária pela política atual (código weak_password). Nenhuma proteção de senha foi desativada."
          : "Não foi possível definir a senha temporária. O vínculo não foi criado.",
      );
  }

  const linked = await context.supabase.rpc("admin_link_collaborator", {
    _user_id: user.id,
    _collaborator_id: collaborator.id,
  });
  if (linked.error)
    return failure(
      "Vínculo não realizado: confira se o colaborador continua ativo e se não há outra conta vinculada. Nenhum vínculo foi substituído.",
    );

  return {
    ok: true,
    matricula: collaborator.matricula,
    message: "Acesso móvel pronto para a matrícula " + collaborator.matricula + ".",
    ...(temporaryPassword ? { temporaryPassword } : {}),
  };
}

async function prepareAccessAfterSave(
  context: AdminContext,
  collaborator: MobileCollaborator,
): Promise<{ accessProvisioned: boolean; message: string; temporaryPassword?: string }> {
  try {
    const result = await provisionCollaboratorAccess(context, collaborator, false);
    return {
      accessProvisioned: result.ok,
      message: result.ok
        ? "Matrícula " + collaborator.matricula + " cadastrada; acesso móvel ativo."
        : "Matrícula " +
          collaborator.matricula +
          " cadastrada, mas o acesso móvel ficou pendente: " +
          result.message,
      ...(result.ok && result.temporaryPassword ? { temporaryPassword: result.temporaryPassword } : {}),
    };
  } catch {
    return {
      accessProvisioned: false,
      message:
        "Matrícula " +
        collaborator.matricula +
        " cadastrada, mas o acesso móvel ficou pendente. Use Criar/Repor acesso móvel para tentar novamente.",
    };
  }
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
      const [current, link] = await Promise.all([
        context.supabase
          .from("collaborators")
          .select("id,matricula,status")
          .eq("id", data.id)
          .single(),
        context.supabase
          .from("collaborator_accounts")
          .select("user_id")
          .eq("collaborator_id", data.id)
          .maybeSingle(),
      ]);
      if (current.error || link.error || !current.data)
        return { ok: false as const, message: "Não foi possível consultar este cadastro." };
      if (data.matricula && current.data.matricula !== data.matricula)
        return {
          ok: false as const,
          message: "A matrícula é gerada no cadastro e não pode ser alterada.",
        };

      const result = await context.supabase
        .from("collaborators")
        .update({
          name: data.name,
          matricula: current.data.matricula,
          phone: data.phone,
          status: data.status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.id)
        .select("id")
        .single();
      if (result.error)
        return { ok: false as const, message: "Não foi possível atualizar o colaborador." };

      const shouldProvision =
        data.status === "ativo" && (current.data.status !== "ativo" || !link.data);
      if (!shouldProvision)
        return {
          ok: true as const,
          matricula: current.data.matricula,
          accessProvisioned: null,
          message: "Cadastro atualizado.",
        };

      const access = await prepareAccessAfterSave(context, {
        id: current.data.id,
        matricula: current.data.matricula,
        status: data.status,
      });
      return { ok: true as const, matricula: current.data.matricula, ...access };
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

    if (data.status !== "ativo")
      return {
        ok: true as const,
        matricula: saved.matricula,
        accessProvisioned: null,
        message: "Colaborador cadastrado com matrícula " + saved.matricula + ".",
      };

    const access = await prepareAccessAfterSave(context, {
      id: saved.id,
      matricula: saved.matricula,
      status: data.status,
    });
    return { ok: true as const, matricula: saved.matricula, ...access };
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
      return { ok: false as const, message: "Colaborador não encontrado no cadastro compartilhado." };
    return provisionCollaboratorAccess(context, collaborator, true);
  });
