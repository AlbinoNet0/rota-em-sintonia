import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { classifyAuthFailure } from "@/lib/auth-failure";

export const requireVerifiedAccount = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ context, next }) => {
    let verification;
    try {
      verification = await context.supabase.auth.getUser();
    } catch {
      throw new Error("SERVICE_UNAVAILABLE: Falha temporária na verificação da sessão.");
    }
    if (verification.error) {
      if (classifyAuthFailure(verification.error) === "temporarily_unavailable") {
        throw new Error("SERVICE_UNAVAILABLE: Falha temporária na verificação da sessão.");
      }
      throw new Error("AUTHENTICATION: Entre novamente para continuar.");
    }
    if (!verification.data.user) throw new Error("AUTHENTICATION: Entre novamente para continuar.");
    return next();
  });
export const requireSecondFactor = createMiddleware({ type: "function" })
  .middleware([requireVerifiedAccount])
  .server(async ({ context, next }) => {
    const { data, error } = await context.supabase.rpc("account_mfa_satisfied");
    if (error || !data)
      throw new Error("AUTHORIZATION: Confirme o código de segurança para continuar.");
    return next();
  });
export const requireAdministrator = createMiddleware({ type: "function" })
  .middleware([requireSecondFactor])
  .server(async ({ context, next }) => {
    const { data, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error || !data) throw new Error("AUTHORIZATION: Acesso administrativo não autorizado.");
    return next();
  });
