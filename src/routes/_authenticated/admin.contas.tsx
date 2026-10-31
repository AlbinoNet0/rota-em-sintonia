import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { linkCollaborator, listAccounts, setAdministrator } from "@/lib/accounts.functions";
import { pageHead } from "@/lib/page-head";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/admin-ui";
export const Route = createFileRoute("/_authenticated/admin/contas")({ head: () => pageHead("Permissões de contas", "Administradores autorizados e eventos de segurança do gerenciamento de rotas."), loader: () => listAccounts(), component: Accounts });
function Accounts() {
  const initial = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  const update = useServerFn(setAdministrator);
  const read = useServerFn(listAccounts);
  const link = useServerFn(linkCollaborator);
  return <><PageHeader title="Acessos de contas" /><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="py-3">Nome de usuário</th><th>Permissão</th><th>Colaborador vinculado</th><th>Ação</th></tr></thead><tbody>{data.accounts.map((account) => <tr key={account.id} className="border-b"><td className="py-4 break-all">{account.username}</td><td>{account.isAdmin ? "Administrador" : "Usuário"}</td><td><select aria-label={`Colaborador de ${account.username}`} className="rounded-md border bg-background px-2 py-2" disabled={busy} value={account.collaboratorId ?? ""} onChange={async (e) => { setBusy(true); try { await link({ data: { userId: account.id, collaboratorId: e.target.value || null } }); setData(await read()); toast.success("Vínculo atualizado."); } catch { toast.error("Não foi possível alterar o vínculo."); } finally { setBusy(false); } }}><option value="">Sem vínculo</option>{data.collaborators.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.matricula}</option>)}</select></td><td><Button variant="outline" disabled={busy || account.id === user.id} onClick={async () => { if (!window.confirm(`${account.isAdmin ? "Revogar" : "Conceder"} administração para ${account.username}?`)) return; setBusy(true); try { await update({ data: { userId: account.id, enabled: !account.isAdmin } }); setData(await read()); toast.success("Permissão atualizada."); } catch { toast.error("Não foi possível alterar a permissão."); } finally { setBusy(false); } }}>{account.isAdmin ? "Revogar administração" : "Autorizar administração"}</Button></td></tr>)}</tbody></table></div><section className="mt-8"><h2 className="text-lg font-bold">Eventos de segurança</h2><ul className="mt-3 divide-y">{data.events.map((event, i) => <li className="py-3 text-sm" key={i}>{event.event === "role_granted" ? "Administração concedida" : event.event === "role_revoked" ? "Administração revogada" : event.event === "collaborator_linked" ? "Colaborador vinculado" : event.event === "collaborator_unlinked" ? "Vínculo removido" : "Cópia salva"} · {new Date(event.created_at).toLocaleString("pt-BR")}</li>)}</ul></section></>;
}