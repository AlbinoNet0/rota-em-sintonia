import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { listAccounts, setAdministrator } from "@/lib/accounts.functions";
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
  return <><PageHeader title="Acessos de contas" /><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="py-3">Nome de usuário</th><th>Permissão</th><th>Ação</th></tr></thead><tbody>{data.accounts.map((account) => <tr key={account.id} className="border-b"><td className="py-4 break-all">{account.username}</td><td>{account.isAdmin ? "Administrador" : "Usuário"}</td><td><Button variant="outline" disabled={busy || account.id === user.id} onClick={async () => { if (!window.confirm(`${account.isAdmin ? "Revogar" : "Conceder"} administração para ${account.username}?`)) return; setBusy(true); try { await update({ data: { userId: account.id, enabled: !account.isAdmin } }); setData(await read()); toast.success("Permissão atualizada."); } catch { toast.error("Não foi possível alterar a permissão."); } finally { setBusy(false); } }}>{account.isAdmin ? "Revogar administração" : "Autorizar administração"}</Button></td></tr>)}</tbody></table></div><section className="mt-8"><h2 className="text-lg font-bold">Eventos de segurança</h2><ul className="mt-3 divide-y">{data.events.map((event, i) => <li className="py-3 text-sm" key={i}>{event.event === "role_granted" ? "Administração concedida" : event.event === "role_revoked" ? "Administração revogada" : "Cópia salva"} · {new Date(event.created_at).toLocaleString("pt-BR")}</li>)}</ul></section></>;
}