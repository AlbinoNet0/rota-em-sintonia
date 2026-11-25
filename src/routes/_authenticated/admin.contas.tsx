import { AccessLogsPanel } from "@/features/access/access-logs-panel";
import type React from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  CircleDashed,
  Copy,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  inviteAdministrator,
  listAccounts,
  setAdministrator,
  updateDisplayName,
} from "@/lib/accounts.functions";
import { provisionMobileAccess, setMobileAccessPassword } from "@/lib/collaborators.functions";
import { pageHead } from "@/lib/page-head";
import { ADMIN_ACCOUNTS_QUERY_KEY } from "@/lib/admin-queries";
import { Button } from "@/components/ui/button";
import { PageHeader, inputCls } from "@/components/admin-ui";
import { Pill } from "@/components/status";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/contas")({
  head: () =>
    pageHead(
      "Acessos",
      "Gerencie separadamente as contas administrativas e os acessos móveis dos colaboradores.",
    ),
  loader: ({ context }) =>
    context.queryClient.fetchQuery({
      queryKey: ADMIN_ACCOUNTS_QUERY_KEY,
      queryFn: () => listAccounts(),
      staleTime: 15_000,
      retry: 1,
    }),
  component: Accounts,
});

function Accounts() {
  const [tab, setTab] = useState<"invite" | "users" | "logs">("users");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const initial = Route.useLoaderData();
  const queryClient = useQueryClient();
  const { user } = Route.useRouteContext();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [provisioningId, setProvisioningId] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<{
    matricula: string;
    temporaryPassword: string;
  } | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<{
    id: string;
    name: string;
    matricula: string;
    accessReady: boolean;
  } | null>(null);
  const [newMobilePassword, setNewMobilePassword] = useState("");
  const [confirmMobilePassword, setConfirmMobilePassword] = useState("");
  const [mobilePasswordError, setMobilePasswordError] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const update = useServerFn(setAdministrator);
  const read = useServerFn(listAccounts);
  const provision = useServerFn(provisionMobileAccess);
  const setMobilePassword = useServerFn(setMobileAccessPassword);
  const router = useRouter();
  const [listWarning, setListWarning] = useState("");
  const invite = useServerFn(inviteAdministrator);
  const rename = useServerFn(updateDisplayName);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFeedback, setInviteFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [renameFeedback, setRenameFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const submitInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = inviteName.trim();
    const email = inviteEmail.trim();
    if (name.length < 2 || name.length > 60) {
      setInviteFeedback({ ok: false, text: "O nome deve ter entre 2 e 60 caracteres." });
      return;
    }
    if (
      !window.confirm(
        "Enviar convite de administrador para " +
          email +
          "? Essa pessoa terá acesso administrativo completo.",
      )
    )
      return;
    setBusy(true);
    setInviteFeedback(null);
    try {
      const result = await invite({ data: { displayName: name, email } });
      setInviteFeedback({ ok: result.ok, text: result.message });
      if (result.ok) {
        setInviteName("");
        setInviteEmail("");
        setListWarning("");
        try {
          await refresh();
        } catch {
          setListWarning(
            "O convite foi enviado, mas a lista não atualizou agora. Recarregue a página.",
          );
        }
      }
    } catch {
      setInviteFeedback({
        ok: false,
        text: "Não foi possível enviar o convite. Confira o nome e o e-mail.",
      });
    } finally {
      setBusy(false);
    }
  };

  const saveName = async () => {
    if (!editing) return;
    const value = editing.value.trim();
    if (value.length < 2 || value.length > 60) {
      setRenameFeedback({ ok: false, text: "O nome deve ter entre 2 e 60 caracteres." });
      return;
    }
    setBusy(true);
    setRenameFeedback(null);
    try {
      await rename({ data: { userId: editing.id, displayName: value } });
      setEditing(null);
      setRenameFeedback({ ok: true, text: "Nome atualizado." });
      setListWarning("");
      try {
        await refresh();
      } catch {
        setListWarning("O nome foi salvo, mas a lista não atualizou agora. Recarregue a página.");
      }
      void router.invalidate();
    } catch {
      setRenameFeedback({ ok: false, text: "Não foi possível atualizar o nome." });
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    const fresh = await read();
    queryClient.setQueryData(ADMIN_ACCOUNTS_QUERY_KEY, fresh);
    setData(fresh);
  };

  const closeMobilePasswordDialog = () => {
    if (passwordBusy) return;
    setPasswordTarget(null);
    setNewMobilePassword("");
    setConfirmMobilePassword("");
    setMobilePasswordError("");
  };

  const submitMobilePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!passwordTarget) return;
    if (newMobilePassword.length < 8 || newMobilePassword.length > 128) {
      setMobilePasswordError("Use uma senha com 8 a 128 caracteres.");
      return;
    }
    if (newMobilePassword !== confirmMobilePassword) {
      setMobilePasswordError("As senhas não correspondem.");
      return;
    }

    setPasswordBusy(true);
    setMobilePasswordError("");
    try {
      const result = await setMobilePassword({
        data: { collaboratorId: passwordTarget.id, password: newMobilePassword },
      });
      if (!result.ok) {
        setMobilePasswordError(result.message);
        return;
      }
      toast.success(result.message);
      setPasswordTarget(null);
      setNewMobilePassword("");
      setConfirmMobilePassword("");
      try {
        await refresh();
      } catch {
        setListWarning("Senha definida, mas a lista não atualizou.");
      }
    } catch {
      setMobilePasswordError(
        "Não foi possível confirmar a alteração. Verifique a conexão e tente novamente.",
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  const changeAdministrator = async (userId: string, username: string, enabled: boolean) => {
    if (userId === user.id) return;
    const action = enabled ? "Conceder administração para " : "Revogar administração de ";
    if (!window.confirm(action + username + "?")) return;

    setBusy(true);
    try {
      await update({ data: { userId, enabled } });
      toast.success(
        enabled ? "Acesso administrativo autorizado." : "Acesso administrativo removido.",
      );
      try {
        await refresh();
      } catch {
        setListWarning("Permissão alterada, mas a lista não atualizou.");
      }
    } catch {
      toast.error("Não foi possível alterar o acesso administrativo.");
    } finally {
      setBusy(false);
    }
  };

  const matches = (name: string, identity: string, status: string, type: string) =>
    (!typeFilter || typeFilter === type) &&
    (!statusFilter || statusFilter === status) &&
    (name + " " + identity).toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"));
  const admins = [...data.administrators, ...data.pendingAdminAccounts];
  const filteredAdmins = admins.filter((a) =>
    matches(
      a.display_name ?? a.username,
      a.email,
      a.isAdmin ? (a.invitedPending ? "pendente" : "autorizado") : "pendente",
      "admin",
    ),
  );
  const filteredCollaborators = data.collaborators.filter((c) =>
    matches(c.name, c.matricula, c.status, "collaborator"),
  );
  return (
    <>
      <PageHeader
        title="Acessos"
        subtitle="Contas administrativas, usuários do transporte e histórico de segurança."
      />
      <div
        role="tablist"
        aria-label="Áreas de Acessos"
        className="mb-7 grid gap-2 rounded-lg border-2 border-foreground/50 bg-card p-2 shadow-sm sm:grid-cols-3"
      >
        {(
          [
            { id: "invite", label: "Cadastrar administrador", icon: ShieldCheck },
            { id: "users", label: "Usuários", icon: CheckCircle2 },
            { id: "logs", label: "Logs", icon: CircleDashed },
          ] as const
        ).map((item) => (
          <Button
            key={item.id}
            role="tab"
            id={`access-${item.id}-tab`}
            aria-controls={`access-${item.id}-panel`}
            aria-selected={tab === item.id}
            variant={tab === item.id ? "default" : "ghost"}
            className="h-auto justify-start whitespace-normal py-3"
            onClick={() => {
              setTab(item.id);
              setEditing(null);
            }}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Button>
        ))}
      </div>
      {tab === "invite" && (
        <section
          role="tabpanel"
          id="access-invite-panel"
          aria-labelledby="access-invite-tab"
          className="max-w-4xl space-y-4"
        >
          <h2 className="text-xl font-semibold">Cadastrar administrador</h2>
          <form onSubmit={submitInvite} className="space-y-4" aria-busy={busy}>
            <h3 className="text-sm font-semibold">Convidar novo administrador</h3>
            <p className="text-sm text-muted-foreground">
              A pessoa recebe um e-mail e define a própria senha pelo link.
            </p>
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
              <label className="space-y-1 text-sm font-medium">
                Nome de exibição
                <input
                  className={inputCls}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  required
                  minLength={2}
                  maxLength={60}
                  autoComplete="off"
                />
              </label>
              <label className="space-y-1 text-sm font-medium">
                E-mail
                <input
                  className={inputCls}
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                  maxLength={254}
                  autoComplete="off"
                />
              </label>
              <Button type="submit" disabled={busy || !!provisioningId}>
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                Enviar convite
              </Button>
            </div>
            {inviteFeedback && (
              <p
                role={inviteFeedback.ok ? "status" : "alert"}
                className={inviteFeedback.ok ? "text-sm text-success" : "text-sm text-danger"}
              >
                {inviteFeedback.text}
              </p>
            )}
          </form>

          <p className="text-sm text-muted-foreground">
            Convide somente pessoas autorizadas. O convite concede administração; cada pessoa cria a
            própria senha e mantém a verificação de segurança da conta.
          </p>
          {listWarning && (
            <p role="alert" className="text-warning">
              {listWarning}
            </p>
          )}
        </section>
      )}
      {tab === "users" && (
        <section
          role="tabpanel"
          id="access-users-panel"
          aria-labelledby="access-users-tab"
          className="space-y-5"
        >
          <div className="flex flex-wrap justify-between gap-3">
            <h2 className="text-xl font-semibold">Usuários</h2>
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                try {
                  await refresh();
                  setListWarning("");
                } catch {
                  setListWarning("Não foi possível atualizar a lista.");
                }
              }}
            >
              Atualizar
            </Button>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-y py-4 text-sm">
            <span>
              <strong>{admins.length}</strong> contas administrativas
            </span>
            <span>
              <strong>
                {data.pendingAdminAccounts.length +
                  data.administrators.filter((a) => a.invitedPending).length}
              </strong>{" "}
              pendentes
            </span>
            <span>
              <strong>{data.collaborators.length}</strong> colaboradores
            </span>
            <span>
              <strong>
                {
                  data.collaborators.filter((c) => c.mobileAccessReady && c.status === "ativo")
                    .length
                }
              </strong>{" "}
              acessos móveis ativos
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Buscar nome, matrícula ou e-mail
              <input
                className={inputCls}
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Tipo
              <select
                className={inputCls}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">Todos</option>
                <option value="admin">Administrador</option>
                <option value="collaborator">Colaborador</option>
              </select>
            </label>
            <label className="text-sm">
              Situação
              <select
                className={inputCls}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">Todas</option>
                <option value="autorizado">Autorizado</option>
                <option value="pendente">Pendente</option>
                <option value="ativo">Ativo</option>
                <option value="inativo">Inativo</option>
              </select>
            </label>
          </div>
          {listWarning && (
            <p role="alert" className="text-warning">
              {listWarning}
            </p>
          )}
          {renameFeedback && (
            <p role="status" className={renameFeedback.ok ? "text-success" : "text-danger"}>
              {renameFeedback.text}
            </p>
          )}
          {filteredAdmins.length + filteredCollaborators.length === 0 && (
            <p className="py-8 text-muted-foreground">Nenhum usuário encontrado.</p>
          )}
          <div className="divide-y border-y">
            {filteredAdmins.map((account) => (
              <article key={account.id} className="grid gap-3 py-4 lg:grid-cols-[1fr_160px_1fr]">
                <div className="min-w-0">
                  <p className="font-semibold break-words">
                    {account.display_name ?? account.username}
                  </p>
                  <p className="break-all text-sm text-muted-foreground">
                    {account.email || "E-mail indisponível"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cadastro: {new Date(account.created_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <div className="text-sm">
                  <Pill tone={account.isAdmin ? "success" : "warning"} icon={ShieldCheck}>
                    Administrador
                  </Pill>
                  <p className="mt-2">
                    {account.isAdmin
                      ? account.invitedPending
                        ? "Autorizado · convite pendente"
                        : "Autorizado"
                      : "Autorização pendente"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  {editing?.id === account.id ? (
                    <>
                      <input
                        aria-label="Nome de exibição"
                        className={inputCls + " max-w-xs"}
                        value={editing.value}
                        maxLength={60}
                        onChange={(e) => setEditing({ id: account.id, value: e.target.value })}
                      />
                      <Button size="sm" disabled={busy} onClick={() => void saveName()}>
                        Salvar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancelar
                      </Button>
                    </>
                  ) : (
                    account.isAdmin && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          setEditing({
                            id: account.id,
                            value: account.display_name ?? account.username,
                          })
                        }
                      >
                        Editar nome
                      </Button>
                    )
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !!provisioningId || account.id === user.id}
                    onClick={() =>
                      void changeAdministrator(
                        account.id,
                        account.display_name ?? account.username,
                        !account.isAdmin,
                      )
                    }
                  >
                    {account.isAdmin ? "Revogar acesso" : "Autorizar administrador"}
                  </Button>
                  {account.id === user.id && (
                    <span className="text-xs text-muted-foreground">Sua conta protegida</span>
                  )}
                </div>
              </article>
            ))}
            {filteredCollaborators.map((collaborator) => (
              <article
                key={collaborator.id}
                className="grid gap-3 py-4 lg:grid-cols-[1fr_160px_1fr]"
              >
                <div>
                  <p className="font-semibold">{collaborator.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {collaborator.matricula} · Colaborador
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Atualizado: {new Date(collaborator.updated_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <div className="text-sm">
                  <Pill
                    tone={collaborator.status === "ativo" ? "success" : "muted"}
                    icon={collaborator.status === "ativo" ? CheckCircle2 : Ban}
                  >
                    {collaborator.status === "ativo" ? "Ativo" : "Inativo"}
                  </Pill>
                  <p className="mt-2">
                    APK:{" "}
                    {collaborator.status !== "ativo"
                      ? "Bloqueado"
                      : collaborator.mobileAccessReady
                        ? "Pronto"
                        : "Pendente"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !!provisioningId || collaborator.status !== "ativo"}
                    onClick={async () => {
                      const verb = collaborator.mobileAccessReady ? "repor" : "gerar";
                      if (
                        !window.confirm(
                          "Deseja " +
                            verb +
                            " o acesso de " +
                            collaborator.name +
                            "? Se já houver uma conta da matrícula, a senha será redefinida e exibida uma única vez.",
                        )
                      )
                        return;

                      setProvisioningId(collaborator.id);
                      try {
                        const result = await provision({
                          data: { collaboratorId: collaborator.id },
                        });
                        if (!result.ok) {
                          toast.error(result.message);
                          return;
                        }
                        if (result.temporaryPassword) {
                          setCredentials({
                            matricula: result.matricula,
                            temporaryPassword: result.temporaryPassword,
                          });
                        }
                        toast.success(result.message);
                        try {
                          await refresh();
                        } catch {
                          toast.error("Acesso criado, mas a lista não conseguiu atualizar agora.");
                        }
                      } catch {
                        toast.error(
                          "Não foi possível gerar o acesso. Confirme a permissão administrativa e tente novamente.",
                        );
                      } finally {
                        setProvisioningId(null);
                      }
                    }}
                  >
                    {provisioningId === collaborator.id ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-4 w-4" />
                    )}
                    {collaborator.mobileAccessReady ? "Repor acesso" : "Gerar acesso"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      busy || !!provisioningId || passwordBusy || collaborator.status !== "ativo"
                    }
                    onClick={() => {
                      setPasswordTarget({
                        id: collaborator.id,
                        name: collaborator.name,
                        matricula: collaborator.matricula,
                        accessReady: collaborator.mobileAccessReady,
                      });
                      setNewMobilePassword("");
                      setConfirmMobilePassword("");
                      setMobilePasswordError("");
                    }}
                  >
                    <KeyRound className="h-4 w-4" />
                    {collaborator.mobileAccessReady ? "Definir senha" : "Criar com senha"}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      {tab === "logs" && <AccessLogsPanel />}
      <Dialog open={!!passwordTarget} onOpenChange={(open) => !open && closeMobilePasswordDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Definir senha do acesso móvel</DialogTitle>
            <DialogDescription>
              {passwordTarget
                ? passwordTarget.accessReady
                  ? `${passwordTarget.name} · matrícula ${passwordTarget.matricula}. A senha nova substituirá a atual.`
                  : `${passwordTarget.name} · matrícula ${passwordTarget.matricula}. O acesso será criado com esta senha.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submitMobilePassword}>
            <div className="space-y-1.5">
              <label htmlFor="mobile-custom-password" className="text-sm font-semibold">
                Nova senha
              </label>
              <input
                id="mobile-custom-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
                className={inputCls}
                value={newMobilePassword}
                onChange={(event) => setNewMobilePassword(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Use 8 a 128 caracteres. A política configurada no serviço de autenticação continua
                ativa.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mobile-custom-password-confirm" className="text-sm font-semibold">
                Confirmar nova senha
              </label>
              <input
                id="mobile-custom-password-confirm"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
                className={inputCls}
                value={confirmMobilePassword}
                onChange={(event) => setConfirmMobilePassword(event.target.value)}
              />
            </div>
            {mobilePasswordError && (
              <p role="alert" className="text-sm text-danger">
                {mobilePasswordError}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={passwordBusy}
                onClick={closeMobilePasswordDialog}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={passwordBusy || !passwordTarget}>
                {passwordBusy ? "Salvando…" : "Salvar senha"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!credentials} onOpenChange={(open) => !open && setCredentials(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Acesso móvel pronto</DialogTitle>
            <DialogDescription>
              Copie estes dados e entregue ao colaborador. A senha aparece apenas agora; se for
              perdida, gere uma nova nesta página.
            </DialogDescription>
          </DialogHeader>
          {credentials && (
            <div className="space-y-4">
              <p className="text-sm">
                Matrícula: <strong>{credentials.matricula}</strong>
              </p>
              <div className="space-y-2">
                <label htmlFor="mobile-temporary-password" className="text-sm font-medium">
                  Senha temporária
                </label>
                <input
                  id="mobile-temporary-password"
                  type="password"
                  aria-label="Senha temporária do acesso móvel"
                  autoComplete="off"
                  className={inputCls + " font-mono"}
                  value={credentials.temporaryPassword}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={!credentials}
              onClick={async () => {
                if (!credentials) return;
                try {
                  await navigator.clipboard.writeText(credentials.temporaryPassword);
                  toast.success("Senha temporária copiada.");
                } catch {
                  toast.error("Não foi possível copiar; selecione a senha e copie manualmente.");
                }
              }}
            >
              <Copy className="h-4 w-4" />
              Copiar senha
            </Button>
            <Button onClick={() => setCredentials(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
