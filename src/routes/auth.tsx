import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Cloud, Mail, ArrowLeft, LogIn } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import "@lovable.dev/cloud-auth-js/styles.css";
import { useCloudAccount } from "@/lib/cloud-account";
import { pageHead } from "@/lib/page-head";
import { Field, inputCls } from "@/components/admin-ui";
import { Button } from "@/components/ui/button";
import { emailSchema, loginSchema, signupSchema } from "@/lib/account-schema";

export const Route = createFileRoute("/auth")({
  head: () =>
    pageHead(
      "Entrar — Gerenciamento de Rotas",
      "Acesso privado aos dados salvos do Sistema de Gerenciamento de Rotas.",
    ),
  component: Auth,
});
function Auth() {
  const { user } = useCloudAccount();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (user) void navigate({ to: "/", replace: true });
  }, [user, navigate]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const parsed =
        mode === "signup"
          ? signupSchema.safeParse({ email, password, username })
          : mode === "login"
            ? loginSchema.safeParse({ email, password })
            : emailSchema.safeParse(email);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Confira os dados informados.");
        return;
      }
      const normalizedEmail = emailSchema.parse(email);
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setMessage(
          "Se houver uma conta com este email, você receberá um link para redefinir a senha.",
        );
      } else if (mode === "signup") {
        const values = signupSchema.parse({ email, password, username });
        const { data, error } = await supabase.auth.signUp({
          email: values.email,
          password: values.password,
          options: { emailRedirectTo: window.location.origin, data: { username: values.username } },
        });
        if (error) throw error;
        if (data.session) await navigate({ to: "/" });
        else
          setMessage(
            "Se o cadastro puder ser concluído, você receberá um email de confirmação. Confira também a pasta de spam.",
          );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        await navigate({ to: "/" });
      }
    } catch {
      setError(
        mode === "login"
          ? "Não foi possível entrar. Confira o email, a senha e a confirmação do cadastro."
          : "Não foi possível concluir. Confira os dados ou tente novamente mais tarde.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function social(provider: "google" | "lovable") {
    setBusy(true);
    setError("");
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: `${window.location.origin}/auth`,
      });
      if (result.error) setError("Não foi possível entrar. Tente novamente.");
      else if (!result.redirected) await navigate({ to: "/" });
    } catch {
      setError("Não foi possível entrar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <Cloud className="mt-8 h-10 w-10 text-primary" />
      <h1 className="mt-4 text-3xl font-bold">
        {mode === "signup" ? "Criar conta" : mode === "forgot" ? "Recuperar senha" : "Entrar"}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">Sistema de Gerenciamento de Rotas</p>
      <form className="mt-7 space-y-4" onSubmit={submit}>
        {mode === "signup" && (
          <Field id="auth-username" label="Nome de usuário">
            <input
              id="auth-username"
              autoComplete="username"
              minLength={3}
              maxLength={30}
              required
              className={inputCls}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </Field>
        )}
        <Field id="auth-email" label="Email">
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        {mode !== "forgot" && (
          <Field id="auth-password" label="Senha">
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={8}
              maxLength={128}
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-success">
            {message}
          </p>
        )}
        <Button disabled={busy} className="h-11 w-full" type="submit">
          {mode === "forgot" ? <Mail /> : <LogIn />}
          {busy
            ? "Aguarde…"
            : mode === "signup"
              ? "Criar conta"
              : mode === "forgot"
                ? "Enviar link"
                : "Entrar"}
        </Button>
      </form>
      {mode !== "forgot" && (
        <div className="mt-5 space-y-3 border-t pt-5">
          <Button
            variant="outline"
            className="h-11 w-full"
            disabled={busy}
            onClick={() => social("google")}
          >
            Continuar com Google
          </Button>
          <Button
            className="lovable-auth-button w-full"
            disabled={busy}
            onClick={() => social("lovable")}
          >
            Continue with Lovable
          </Button>
        </div>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button
          variant="link"
          onClick={() => {
            setMode(mode === "signup" ? "login" : "signup");
            setMessage("");
            setError("");
          }}
        >
          {mode === "signup" ? "Já tenho conta" : "Criar uma conta"}
        </Button>
        <Button
          variant="link"
          onClick={() => {
            setMode(mode === "forgot" ? "login" : "forgot");
            setMessage("");
            setError("");
          }}
        >
          {mode === "forgot" ? "Voltar ao login" : "Esqueci minha senha"}
        </Button>
      </div>
    </main>
  );
}
