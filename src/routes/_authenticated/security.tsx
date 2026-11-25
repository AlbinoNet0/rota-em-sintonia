import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, KeyRound, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { readAccountAccess } from "@/lib/accounts.functions";
import { codeSchema, passwordSchema } from "@/lib/account-schema";
import { pageHead } from "@/lib/page-head";
import { Field, inputCls } from "@/components/admin-ui";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/security")({
  head: () =>
    pageHead(
      "Segurança da conta",
      "Verificação em duas etapas, alteração de senha e encerramento das sessões.",
    ),
  loader: async () => {
    const [access, factors] = await Promise.all([
      readAccountAccess(),
      supabase.auth.mfa.listFactors(),
    ]);
    if (factors.error) throw new Error("Não foi possível consultar a segurança da conta.");
    return { access, factors: factors.data.totp };
  },
  component: SecurityPage,
});
function SecurityPage() {
  const initial = Route.useLoaderData();
  const { queryClient } = Route.useRouteContext();
  const navigate = useNavigate();
  const accessFn = useServerFn(readAccountAccess);
  const [factors, setFactors] = useState(initial.factors);
  const [pending, setPending] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [verified, setVerified] = useState(!initial.access.mfaRequired);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
    } catch {
      setError("Não foi possível concluir. Confira os dados e tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  async function refreshFactors() {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    setFactors(data.totp);
  }
  const confirmed = factors.find((f) => f.status === "verified");
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <Button asChild variant="link" className="px-0">
        <Link to="/cloud">Minha conta</Link>
      </Button>
      <ShieldCheck className="mt-5 h-10 w-10 text-primary" />
      <h1 className="mt-4 text-3xl font-bold">Segurança da conta</h1>
      {error && (
        <p role="alert" className="mt-5 text-danger">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-5 text-success">
          {message}
        </p>
      )}
      <section className="mt-8 border-y py-6">
        <h2 className="text-xl font-semibold">Verificação em duas etapas</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {confirmed ? "Autenticador ativado" : "Autenticador não ativado"}
        </p>
        {!confirmed && !pending && (
          <Button
            className="mt-4"
            disabled={busy}
            onClick={() =>
              action(async () => {
                for (const f of factors.filter((f) => f.status !== "verified")) {
                  const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
                  if (error) throw error;
                }
                const { data, error } = await supabase.auth.mfa.enroll({
                  factorType: "totp",
                  friendlyName: "Rotas",
                });
                if (error) throw error;
                setPending({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
              })
            }
          >
            Ativar autenticador
          </Button>
        )}
        {pending && (
          <div className="mt-4">
            <img src={pending.qr} alt="QR de configuração do autenticador" className="h-48 w-48" />
            <p className="mt-3 text-sm">Chave de configuração</p>
            <code className="block break-all py-2">{pending.secret}</code>
          </div>
        )}
        {(pending || confirmed) && (
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = codeSchema.safeParse(code);
              if (!parsed.success) {
                setError(parsed.error.issues[0]?.message ?? "Código inválido.");
                return;
              }
              void action(async () => {
                const factorId = pending?.id ?? confirmed?.id;
                if (!factorId) return;
                const { error } = await supabase.auth.mfa.challengeAndVerify({
                  factorId,
                  code: parsed.data,
                });
                if (error) throw error;
                setCode("");
                setPending(null);
                await refreshFactors();
                setVerified(true);
                await queryClient.invalidateQueries();
                const access = await accessFn();
                setMessage("Código confirmado.");
                if (initial.access.mfaRequired) await navigate({ to: "/", replace: true });
              });
            }}
          >
            <Field id="mfa-code" label="Código do autenticador">
              <input
                id="mfa-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={inputCls}
              />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={busy}>
                Confirmar código
              </Button>
              {pending && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    action(async () => {
                      const { error } = await supabase.auth.mfa.unenroll({ factorId: pending.id });
                      if (error) throw error;
                      setPending(null);
                      setCode("");
                      await refreshFactors();
                    })
                  }
                >
                  Cancelar ativação
                </Button>
              )}
            </div>
          </form>
        )}
        {confirmed && verified && (
          <Button
            variant="outline"
            className="mt-4"
            disabled={busy}
            onClick={() =>
              action(async () => {
                if (!window.confirm("Desativar a verificação em duas etapas?")) return;
                const { error } = await supabase.auth.mfa.unenroll({ factorId: confirmed.id });
                if (error) throw error;
                await refreshFactors();
                setMessage("Autenticador desativado.");
              })
            }
          >
            Desativar autenticador
          </Button>
        )}
      </section>
      <section className="py-6">
        <h2 className="text-xl font-semibold">Alterar senha</h2>
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = passwordSchema.safeParse(password);
            if (!parsed.success || password !== confirm) {
              setError(
                parsed.success
                  ? "As senhas devem ser iguais."
                  : (parsed.error.issues[0]?.message ?? "Senha inválida."),
              );
              return;
            }
            void action(async () => {
              const { error } = await supabase.auth.updateUser({
                password: parsed.data,
                current_password: current,
              });
              if (error) throw error;
              setPassword("");
              setCurrent("");
              setConfirm("");
              setMessage("Senha atualizada.");
            });
          }}
        >
          <Field label="Senha atual" id="current-password">
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Nova senha" id="change-password">
            <input
              id="change-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Confirmar nova senha" id="change-confirm">
            <input
              id="change-confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Button type="submit" disabled={busy || !verified}>
            <KeyRound />
            Atualizar senha
          </Button>
        </form>
      </section>
      <section className="border-t pt-6">
        <h2 className="text-xl font-semibold">Sessões</h2>
        <Button
          variant="outline"
          className="mt-4"
          disabled={busy}
          onClick={() =>
            action(async () => {
              await queryClient.cancelQueries();
              queryClient.clear();
              const { error } = await supabase.auth.signOut({ scope: "global" });
              if (error) throw error;
              await navigate({ to: "/auth", replace: true });
            })
          }
        >
          <LogOut />
          Sair de todos os dispositivos
        </Button>
      </section>
    </main>
  );
}
