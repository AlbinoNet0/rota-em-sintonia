import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { useStore, fmtDateTime, fmtDuration } from "@/lib/store";
import { pageHead } from "@/lib/page-head";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { DemoTag, EmptyState, RoutePill } from "@/components/status";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/admin/relatorios")({ head: () => pageHead("Relatórios de execução", "Consulta demonstrativa por período, rota e colaborador, com tempos registrados e execuções incompletas."), component: Reports });
function Reports() {
  const { state } = useStore();
  const [from, setFrom] = useState(""); const [until, setUntil] = useState(""); const [routeId, setRouteId] = useState(""); const [collaboratorId, setCollaboratorId] = useState("");
  const invalid = !!from && !!until && from > until;
  const list = invalid ? [] : state.routes.filter((r) => r.startedAt && (!routeId || r.id === routeId) && (!collaboratorId || r.collaboratorId === collaboratorId) && (!from || new Date(r.startedAt).getTime() >= new Date(`${from}T00:00:00`).getTime()) && (!until || new Date(r.startedAt).getTime() <= new Date(`${until}T23:59:59.999`).getTime()));
  const collab = (id?: string) => state.collaborators.find((c) => c.id === id)?.name ?? "—";
  function download() {
    const rows = [["Rota", "Colaborador", "Estado", "Início", "Fim", "Tempo concluído"], ...list.map((r) => [r.code + " · " + r.name, collab(r.collaboratorId), r.status, fmtDateTime(r.startedAt), fmtDateTime(r.finishedAt), fmtDuration(r.startedAt, r.finishedAt)])];
    const blob = new Blob(["\uFEFF" + rows.map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "relatorio-demonstrativo.csv"; a.click(); URL.revokeObjectURL(url);
  }
  return <><PageHeader title="Relatórios de execução" subtitle={<DemoTag />} actions={<Button variant="outline" disabled={!list.length} onClick={download}><Download />Exportar CSV</Button>} />
    <div className="mb-6 grid items-end gap-4 border-y py-5 sm:grid-cols-2 xl:grid-cols-5"><Field label="Início do período" id="report-from"><input type="date" id="report-from" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="Fim do período" id="report-until"><input type="date" id="report-until" className={inputCls} value={until} onChange={(e) => setUntil(e.target.value)} /></Field><Field label="Rota" id="report-route"><select id="report-route" className={inputCls} value={routeId} onChange={(e) => setRouteId(e.target.value)}><option value="">Todas as rotas</option>{state.routes.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.name}</option>)}</select></Field><Field label="Colaborador" id="report-collab"><select id="report-collab" className={inputCls} value={collaboratorId} onChange={(e) => setCollaboratorId(e.target.value)}><option value="">Todos os colaboradores</option>{state.collaborators.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field><Button variant="ghost" onClick={() => { setFrom(""); setUntil(""); setRouteId(""); setCollaboratorId(""); }}><RotateCcw />Limpar filtros</Button></div>
    {invalid && <p role="alert" className="mb-4 text-sm text-danger">O fim do período deve ser igual ou posterior ao início.</p>}
    <div className="mb-6 flex flex-wrap gap-8"><div><p className="font-display text-3xl font-bold">{list.length}</p><p className="text-sm text-muted-foreground">Execuções no período</p></div><div><p className="font-display text-3xl font-bold text-success">{list.filter((r) => r.status === "finalizada").length}</p><p className="text-sm text-muted-foreground">Finalizadas</p></div><div><p className="font-display text-3xl font-bold text-accent-strong">{list.filter((r) => r.status !== "finalizada").length}</p><p className="text-sm text-muted-foreground">Sem finalização confirmada</p></div></div>
    {!list.length ? <EmptyState title="Nenhuma execução no período selecionado" text="Ajuste os filtros para consultar outros registros." /> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b text-muted-foreground">{["Rota / colaborador", "Estado", "Início", "Finalização", "Tempo de execução"].map((h) => <th key={h} className="px-2 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>{list.map((r) => <tr key={r.id} className="border-b"><td className="px-2 py-4"><Link to="/admin/rotas/$id" params={{ id: r.id }} className="font-semibold text-primary">{r.code} · {r.name}</Link><p className="text-xs text-muted-foreground">{collab(r.collaboratorId)}</p></td><td className="px-2"><RoutePill s={r.status} /></td><td className="px-2">{fmtDateTime(r.startedAt)}</td><td className="px-2">{fmtDateTime(r.finishedAt)}</td><td className="px-2">{r.finishedAt ? fmtDuration(r.startedAt, r.finishedAt) : <span className="text-accent-strong">{r.status === "em_andamento" ? "Em andamento · parcial" : "Execução incompleta"}</span>}</td></tr>)}</tbody></table></div>}
    <p className="mt-5 text-xs text-muted-foreground">Período baseado no início registrado, no horário local. Tempos concluídos representam a diferença entre início e finalização confirmados; execuções sem finalização não têm duração definitiva.</p>
  </>;
}
