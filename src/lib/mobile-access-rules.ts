import { z } from "zod";
import { formatPhone, isValidPhone } from "./registration-rules";

export const mobileRegistrationSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^OP-[1-9]\d{3}$/,
    "A matrícula deve seguir OP-WXYZ: hífen e quatro dígitos, com W entre 1 e 9.",
  );
export const collaboratorIdSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9_-]+$/);
export const mobileAccessInputSchema = z.object({ collaboratorId: collaboratorIdSchema }).strict();
export const mobilePasswordInputSchema = z
  .object({
    collaboratorId: collaboratorIdSchema,
    password: z
      .string()
      .min(8, "Use ao menos 8 caracteres.")
      .max(128, "Use no máximo 128 caracteres."),
  })
  .strict();
export const collaboratorInputSchema = z
  .object({
    id: collaboratorIdSchema.optional(),
    name: z.string().trim().min(3).max(120),
    matricula: mobileRegistrationSchema.optional(),
    phone: z.string().trim().max(30).refine(isValidPhone).transform(formatPhone),
    status: z.enum(["ativo", "inativo"]),
  })
  .strict();
export function mobileIdentity(matricula: string) {
  const canonical = mobileRegistrationSchema.parse(matricula);
  return {
    email: `${canonical.toLowerCase()}@auth.rotaemsintonia.example.com`,
    username: canonical.toLowerCase().replace("-", "_"),
  };
}

export function mobileAccessConflict(input: {
  status: string;
  isAdmin: boolean;
  collaboratorId: string;
  userId: string;
  userLink: string | null;
  collaboratorUser: string | null;
}): string | null {
  if (input.status !== "ativo")
    return "Colaborador inativo: o acesso móvel não pode ser criado ou reposto.";
  if (input.isAdmin) return "A conta desta matrícula é administrativa e não pode ser reutilizada.";
  if (input.userLink && input.userLink !== input.collaboratorId)
    return "A conta desta matrícula já está vinculada a outro colaborador.";
  if (input.collaboratorUser && input.collaboratorUser !== input.userId)
    return "Este colaborador já possui outra conta vinculada. Nenhum vínculo foi substituído.";
  return null;
}
