import { z } from "zod";
export const accessLogFilterSchema = z
  .object({
    page: z.number().int().min(0).max(100000),
    search: z.string().trim().max(100),
    event: z.string().max(60),
    result: z.enum(["", "success", "failure", "unknown", "requested"]),
    from: z.string().datetime().nullable(),
    to: z.string().datetime().nullable(),
  })
  .strict();
export const accessLogResponseSchema = z.object({
  total: z.number(),
  rows: z.array(
    z.object({
      id: z.string(),
      event: z.string(),
      created_at: z.string(),
      result: z.string(),
      source: z.string(),
      actor: z.string(),
      target: z.string(),
      matricula: z.string().nullable(),
      details: z.record(z.string(), z.union([z.string(), z.boolean(), z.number(), z.null()])),
    }),
  ),
});
export const accessEventLabels: Record<string, string> = {
  role_granted: "Administrador autorizado",
  role_revoked: "Administração revogada",
  workspace_saved: "Cópia salva",
  collaborator_linked: "Colaborador vinculado",
  collaborator_unlinked: "Vínculo removido",
  admin_invited: "Convite de administrador",
  admin_name_updated: "Nome atualizado",
  mobile_access_created: "Criação/ativação de acesso móvel",
  mobile_password_generated: "Senha móvel gerada/reposta",
  mobile_password_manual: "Senha móvel definida pelo administrador",
  session_verified: "Sessão autenticada verificada",
  logout_requested: "Saída solicitada",
};
