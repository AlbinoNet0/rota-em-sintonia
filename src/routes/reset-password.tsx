import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/page-head";
import { Field, inputCls } from "@/components/admin-ui";
import { Button } from "@/components/ui/button";
import { passwordSchema } from "@/lib/account-schema";
export const Route = createFileRoute("/reset-password")({ head: () => pageHead("Redefinir senha", "Recuperação segura de acesso à conta do Sistema de Gerenciamento de Rotas."), component: ResetPassword });
function ResetPassword() {
  const [recovery, setRecovery] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const hashRecovery = new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => { if (active) setRecovery(!error && !!data.user && (hashRecovery || sessionStorage.getItem("sgr-password-recovery") === "1")); });
    return () => { active = false; };
  }, []);
  return <main className="mx-auto max-w-md px-5 py-12"><h1 className="text-3xl font-bold">Redefinir senha</h1>{!recovery ? <p className="mt-4 text-sm text-muted-foreground">Abra o link de recuperação recebido por email. Se expirou, solicite outro.</p> : <form className="mt-6 space-y-4" onSubmit={async (e) => { e.preventDefault(); setError(""); const parsed = passwordSchema.safeParse(password); if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Senha inválida."); return; } if (password !== confirm) { setError("As senhas devem ser iguais."); return; } setBusy(true); try { const { error } = await supabase.auth.updateUser({ password: parsed.data }); if (error) throw error; sessionStorage.removeItem("sgr-password-recovery"); setPassword(""); setConfirm(""); setMessage("Senha atualizada."); } catch { setError("Não foi possível redefinir. Solicite um novo link ou tente outra senha."); } finally { setBusy(false); } }}><Field label="Nova senha" id="new-password"><input type="password" id="new-password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} /></Field><Field label="Confirmar senha" id="confirm-password"><input type="password" id="confirm-password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} /></Field>{error && <p role="alert" className="text-danger">{error}</p>}{message && <p role="status" className="text-success">{message}</p>}<Button disabled={busy || !!message} type="submit">Salvar nova senha</Button></form>}<Button asChild variant="link" className="mt-5"><Link to="/auth">Voltar ao acesso</Link></Button></main>;
}