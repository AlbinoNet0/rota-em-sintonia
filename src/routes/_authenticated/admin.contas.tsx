import { createFileRoute } from "@tanstack/react-router";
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
import { listAccounts, setAdministrator } from "@/lib/accounts.functions";
import { provisionMobileAccess } from "@/lib/collaborators.functions";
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
  const update = useServerFn(setAdministrator);
  const read = useServerFn(listAccounts);
  const provision = useServerFn(provisionMobileAccess);

  const refresh = async () => {
    setData(await read());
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

          <div>
            <h3 className="mb-3 text-sm font-semibold">Administradores autorizados</h3>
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
                          <span className="font-medium">{account.username}</span>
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
                              void changeAdministrator(account.id, account.username, false)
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
                        <td className="py-3 pr-3 font-medium">{account.username}</td>
                        <td className="pr-3">
                          {new Date(account.created_at).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !!provisioningId}
                            onClick={() =>
                              void changeAdministrator(account.id, account.username, true)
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
              Gere ou reponha aqui as credenciais do APK. O login é feito com a matrícula completa e a senha temporária.
            </p>
          </div>

          {data.collaborators.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Cadastre primeiro os colaboradores na página Colaboradores.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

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
