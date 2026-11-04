import type React from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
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
import { inviteAdministrator, listAccounts, setAdministrator, updateDisplayName } from "@/lib/accounts.functions";
import { provisionMobileAccess, setMobileAccessPassword } from "@/lib/collaborators.functions";
import { pageHead } from "@/lib/page-head";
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
  loader: () => listAccounts(),
  component: Accounts,
});

const eventLabels: Record<string, string> = {
  role_granted: "Acesso administrativo concedido",
  role_revoked: "Acesso administrativo removido",
  collaborator_linked: "Acesso do colaborador vinculado",
  collaborator_unlinked: "Vínculo do colaborador removido",
  workspace_saved: "Cópia salva",
};

function Accounts() {
  const initial = Route.useLoaderData();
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
    if (!window.confirm("Enviar convite de administrador para " + email + "? Essa pessoa terá acesso administrativo completo.")) return;
    setBusy(true);
    setInviteFeedback(null);
    try {
      const result = await invite({ data: { displayName: name, email } });
      setInviteFeedback({ ok: result.ok, text: result.message });
      if (result.ok) {
        setInviteName("");
        setInviteEmail("");
        setListWarning("");
        try { await refresh(); } catch { setListWarning("O convite foi enviado, mas a lista não atualizou agora. Recarregue a página."); }
      }
    } catch {
      setInviteFeedback({ ok: false, text: "Não foi possível enviar o convite. Confira o nome e o e-mail." });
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
      try { await refresh(); } catch { setListWarning("O nome foi salvo, mas a lista não atualizou agora. Recarregue a página."); }
      void router.invalidate();
    } catch {
      setRenameFeedback({ ok: false, text: "Não foi possível atualizar o nome." });
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setData(await read());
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
    } catch {
      setMobilePasswordError("Não foi possível confirmar a alteração. Verifique a conexão e tente novamente.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const changeAdministrator = async (
    userId: string,
    username: string,
    enabled: boolean,
  ) => {
    if (userId === user.id) return;
    const action = enabled ? "Conceder administração para " : "Revogar administração de ";
    if (!window.confirm(action + username + "?")) return;

    setBusy(true);
    try {
      await update({ data: { userId, enabled } });
      await refresh();
      toast.success(enabled ? "Acesso administrativo autorizado." : "Acesso administrativo removido.");
    } catch {
      toast.error("Não foi possível alterar o acesso administrativo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Acessos"
        subtitle="Administradores do sistema e colaboradores do transporte têm áreas próprias."
      />

      <div className="space-y-6">
        <section className="card-surface space-y-5 p-4 md:p-6">
          <div>
            <h2 className="text-lg font-bold">Acessos de administradores</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Autorize contas administrativas cadastradas e remova permissões quando necessário.
            </p>
          </div>

          <form onSubmit={submitInvite} className="rounded-lg border p-4 space-y-3" aria-busy={busy}>
            <h3 className="text-sm font-semibold">Convidar novo administrador</h3>
            <p className="text-sm text-muted-foreground">A pessoa recebe um e-mail e define a própria senha pelo link.</p>
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
              <label className="space-y-1 text-sm font-medium">
                Nome de exibição
                <input className={inputCls} value={inviteName} onChange={(e) => setInviteName(e.target.value)} required minLength={2} maxLength={60} autoComplete="off" />
              </label>
              <label className="space-y-1 text-sm font-medium">
                E-mail
                <input className={inputCls} type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required maxLength={254} autoComplete="off" />
              </label>
              <Button type="submit" disabled={busy || !!provisioningId}>
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                Enviar convite
              </Button>
            </div>
            {inviteFeedback && (
              <p role={inviteFeedback.ok ? "status" : "alert"} className={inviteFeedback.ok ? "text-sm text-success" : "text-sm text-danger"}>
                {inviteFeedback.text}
              </p>
            )}
          </form>

          <div>
            <h3 className="mb-3 text-sm font-semibold">Administradores autorizados</h3>
            {listWarning && <p role="alert" className="mb-2 text-sm text-warning">{listWarning}</p>}
            {renameFeedback && (
              <p role={renameFeedback.ok ? "status" : "alert"} className={renameFeedback.ok ? "mb-2 text-sm text-success" : "mb-2 text-sm text-danger"}>
                {renameFeedback.text}
              </p>
            )}
            {data.administrators.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma conta administrativa autorizada.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-2 pr-3 font-semibold">Conta</th>
                      <th className="pr-3 font-semibold">Cadastrada em</th>
                      <th className="text-right font-semibold">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.administrators.map((account) => (
                      <tr key={account.id} className="border-b last:border-0">
                        <td className="py-3 pr-3">
                          {editing?.id === account.id ? (
                            <span className="flex flex-wrap items-center gap-2">
                              <input aria-label="Nome de exibição" className={inputCls + " max-w-xs"} value={editing.value} maxLength={60} onChange={(e) => setEditing({ id: account.id, value: e.target.value })} />
                              <Button size="sm" disabled={busy} onClick={() => void saveName()}>{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}Salvar</Button>
                              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(null)}>Cancelar</Button>
                            </span>
                          ) : (
                            <span className="mr-2 inline-flex items-center gap-2">
                              <span className="font-medium">{account.display_name ?? account.username}</span>
                              <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRenameFeedback(null); setEditing({ id: account.id, value: account.display_name ?? account.username }); }}>Editar nome</Button>
                            </span>
                          )}
                          <Pill tone="success" icon={ShieldCheck}>
                            Administrador
                          </Pill>
                        </td>
                        <td className="pr-3">
                          {new Date(account.created_at).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !!provisioningId || account.id === user.id}
                            onClick={() =>
                              void changeAdministrator(account.id, account.display_name ?? account.username, false)
                            }
                          >
                            Revogar acesso
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="border-t pt-4">
            <h3 className="mb-1 text-sm font-semibold">Contas aguardando autorização</h3>
            <p className="mb-3 text-sm text-muted-foreground">
              Autorize somente contas que devem administrar o sistema.
            </p>
            {data.pendingAdminAccounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma conta aguardando autorização.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-2 pr-3 font-semibold">Conta</th>
                      <th className="pr-3 font-semibold">Cadastrada em</th>
                      <th className="text-right font-semibold">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pendingAdminAccounts.map((account) => (
                      <tr key={account.id} className="border-b last:border-0">
                        <td className="py-3 pr-3 font-medium">{account.display_name ?? account.username}</td>
                        <td className="pr-3">
                          {new Date(account.created_at).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !!provisioningId}
                            onClick={() =>
                              void changeAdministrator(account.id, account.display_name ?? account.username, true)
                            }
                          >
                            Autorizar administrador
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="border-t pt-4">
            <h3 className="mb-2 text-sm font-semibold">Eventos de segurança</h3>
            {data.events.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ainda não há eventos registrados.</p>
            ) : (
              <ul className="divide-y">
                {data.events.map((event, index) => (
                  <li className="py-2 text-sm" key={event.created_at + event.event + index}>
                    {eventLabels[event.event] ?? "Evento de acesso"} ·{" "}
                    {new Date(event.created_at).toLocaleString("pt-BR")}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card-surface space-y-4 p-4 md:p-6">
          <div>
            <h2 className="text-lg font-bold">Acessos dos colaboradores do transporte</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Gere uma senha temporária ou defina uma senha própria para o APK. O login usa a matrícula completa; a senha personalizada é definida somente por um administrador.
            </p>
          </div>

          {data.collaborators.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Cadastre primeiro os colaboradores na página Colaboradores.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-semibold">Colaborador</th>
                    <th className="pr-3 font-semibold">Matrícula</th>
                    <th className="pr-3 font-semibold">Situação</th>
                    <th className="pr-3 font-semibold">Acesso no APK</th>
                    <th className="text-right font-semibold">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {data.collaborators.map((collaborator) => (
                    <tr key={collaborator.id} className="border-b last:border-0">
                      <td className="py-3 pr-3 font-medium">{collaborator.name}</td>
                      <td className="pr-3">{collaborator.matricula}</td>
                      <td className="pr-3">
                        {collaborator.status === "ativo" ? (
                          <Pill tone="success" icon={CheckCircle2}>Ativo</Pill>
                        ) : (
                          <Pill tone="muted" icon={Ban}>Inativo</Pill>
                        )}
                      </td>
                      <td className="pr-3">
                        {collaborator.status !== "ativo" ? (
                          <Pill tone="muted" icon={Ban}>Bloqueado</Pill>
                        ) : collaborator.mobileAccessReady ? (
                          <Pill tone="success" icon={CheckCircle2}>Pronto</Pill>
                        ) : (
                          <Pill tone="warning" icon={CircleDashed}>Pendente</Pill>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-2">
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
                                toast.error(
                                  "Acesso criado, mas a lista não conseguiu atualizar agora.",
                                );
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
                          disabled={busy || !!provisioningId || passwordBusy || collaborator.status !== "ativo"}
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <Dialog
        open={!!passwordTarget}
        onOpenChange={(open) => !open && closeMobilePasswordDialog()}
      >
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
                Use 8 a 128 caracteres. A política configurada no serviço de autenticação continua ativa.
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
              Copie estes dados e entregue ao colaborador. A senha aparece apenas agora; se for perdida, gere uma nova nesta página.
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
