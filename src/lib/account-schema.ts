import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Informe um email válido.")
  .max(254);
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "Use de 3 a 30 letras, números ou sublinhado.");
export const passwordSchema = z
  .string()
  .min(8, "Use ao menos 8 caracteres.")
  .max(128, "Use no máximo 128 caracteres.");
export const signupSchema = z
  .object({ email: emailSchema, username: usernameSchema, password: passwordSchema })
  .strict();
export const loginSchema = z.object({ email: emailSchema, password: passwordSchema }).strict();
export const codeSchema = z
  .string()
  .regex(/^\d{6}$/, "Informe os seis dígitos do aplicativo autenticador.");
export function permitsAdministration(isAdmin: boolean, mfaRequired: boolean) {
  return isAdmin && !mfaRequired;
}
