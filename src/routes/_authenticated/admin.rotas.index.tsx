import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Pencil, ArrowRight, Search, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { newPointId, type AppState, type Route as RouteData, type Point } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { saveRoute, assignRoute as assignRouteFn } from "@/lib/operations.functions";
import { pageHead } from "@/lib/page-head";
import { canAssignRoute, canEditRoute } from "@/lib/operation-rules";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { RoutePill, routeLabel, EmptyState } from "@/components/status";
import { PointEditor } from "@/components/point-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/rotas/")({ head: () => pageHead("Rotas e atribuições", "Definição de rotas, sequência de pontos e atribuição de colaboradores e veículos."), component: RoutesPage });
type Form = { id?: string; code: string; name: string; points: Point[]; version?: number };
function RoutesPage() {
  const { data, loading, error: loadError, refresh } = useOperations();
  const state = data as AppState;
  const saveRouteCall = useServerFn(saveRoute);
  const assignCall = useServerFn(assignRouteFn);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("todos");
  const [form, setForm] = useState<Form | null>(null);
  const [assignment, setAssignment] = useState<RouteData | null>(null);
  const [collaboratorId, setCollaborator] = useState("");
  const [vehicleId, setVehicle] = useState("");
  const [error, setError] = useState("");
  const list = state.routes.filter((r) => (status === "todos" || status === r.status) && `${r.code} ${r.name}`.toLowerCase().includes(q.toLowerCase()));
  async function save() {
    if (!form) return;
    if (form.id && !canEditRoute(state, form.id)) { setError("Esta execução já começou. Altere a sequência pelo acompanhamento da rota."); return; }
    if (!form.code.trim() || !form.name.trim()) { setError("Informe o código e o nome da rota."); return; }
    if (state.routes.some((r) => r.code.toLowerCase() === form.code.trim().toLowerCase() && r.id !== form.id)) { setError("Este código já pertence a outra rota."); return; }
    if (!form.points.length || form.points.some((p) => !p.name.trim() || !p.address.trim())) { setError("Adicione ao menos um ponto e preencha nome e endereço de todos os pontos."); return; }
    setBusy(true);
    try {
      const result = await saveRouteCall({ data: { id: form.id, expectedVersion: form.version, code: form.code.trim(), name: form.name.trim(), points: form.points.map((p) => ({ ...p, name: p.name.trim(), address: p.address.trim() })) } });
      if (!result.ok) { setError(result.message); return; }
      await refresh(); setForm(null); toast.success("Definição da rota salva na base operacional");
    } catch { setError("Não foi possível salvar a rota. Verifique a conexão e tente novamente."); } finally { setBusy(false); }
  }
  async function assign() {
    if (!assignment) return;
    if (!canAssignRoute(state, assignment.id, collaboratorId || undefined, vehicleId || undefined)) { setError("A atribuição não está mais disponível. Confira o estado da rota, do colaborador e do veículo."); return; }
    setBusy(true);
    try {
      const result = await assignCall({ data: { routeId: assignment.id, collaboratorId: collaboratorId || null, vehicleId: vehicleId || null } });
      if (!result.ok) { setError(result.message); return; }
      await refresh(); setAssignment(null); toast.success("Atribuição salva; o aplicativo recebe a rota na próxima sincronização");
    } catch { setError("Não foi possível salvar a atribuição. Verifique a conexão e tente novamente."); } finally { setBusy(false); }
  }
  return <>
    <PageHeader title="Rotas e atribuições" subtitle="Definição, sequência de pontos e atribuições" actions={<Button onClick={() => { setError(""); setForm({ code: "", name: "", points: [{ id: newPointId(), name: "", address: "" }] }); }}><Plus />Nova rota</Button>} />
    <div className="mb-6 flex flex-wrap gap-3">
      <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="Buscar rota" className={inputCls + " pl-9"} placeholder="Buscar por código ou nome" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <select aria-label="Filtrar estado da rota" className={inputCls + " sm:w-auto"} value={status} onChange={(e) => setStatus(e.target.value)}><option value="todos">Todos os estados</option>{Object.entries(routeLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    </div>
    {loadError && <p role="alert" className="mb-4 text-sm text-danger">{loadError}</p>}
    {loading ? <p className="text-sm text-muted-foreground">Carregando rotas da base operacional…</p> : !list.length ? <EmptyState title="Nenhuma rota encontrada" text="Ajuste a busca ou os filtros." /> : <div className="divide-y border-y">{list.map((r) => {
      const editable = canEditRoute(state, r.id);
      return <article key={r.id} className="flex flex-wrap items-center gap-4 py-5">
        <div className="min-w-0 flex-1"><div className="mb-2 flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-accent-strong">{r.code}</span><RoutePill s={r.status} /></div><h2 className="text-lg font-semibold">{r.name}</h2><p className="mt-1 text-sm text-muted-foreground">{r.points.length} pontos · {state.collaborators.find((c) => c.id === r.collaboratorId)?.name ?? "Sem colaborador"} · {state.vehicles.find((v) => v.id === r.vehicleId)?.plate ?? "Sem veículo"}</p></div>
        <div className="flex flex-wrap gap-2">
          {editable && <><Button variant="ghost" size="icon" title="Editar definição" aria-label={`Editar ${r.code}`} onClick={() => { setError(""); setForm({ id: r.id, version: r.version, code: r.code, name: r.name, points: r.points.map((p) => ({ ...p })) }); }}><Pencil /></Button><Button variant="outline" onClick={() => { setError(""); setAssignment(r); setCollaborator(r.collaboratorId ?? ""); setVehicle(r.vehicleId ?? ""); }}><UserRoundCheck />Atribuir</Button></>}
          <Button variant="secondary" asChild><Link to="/admin/rotas/$id" params={{ id: r.id }}>Acompanhar<ArrowRight /></Link></Button>
        </div>
      </article>;
    })}</div>}
    <Dialog open={!!form} onOpenChange={(open) => !open && setForm(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{form?.id ? "Editar rota" : "Nova rota"}</DialogTitle><DialogDescription>Definição e sequência dos pontos da rota</DialogDescription></DialogHeader>
      {form && <div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field id="route-code" label="Código"><input id="route-code" className={inputCls} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Field><Field id="route-name" label="Nome da rota"><input id="route-name" className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field></div><h3 className="font-semibold">Sequência de pontos</h3><PointEditor points={form.points} onChange={(points) => setForm({ ...form, points })} /></div>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}<DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button disabled={busy} onClick={save}>{busy ? "Salvando…" : "Salvar rota"}</Button></DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!assignment} onOpenChange={(open) => !open && setAssignment(null)}><DialogContent><DialogHeader><DialogTitle>Atribuir {assignment?.code}</DialogTitle><DialogDescription>{assignment?.name}</DialogDescription></DialogHeader>
      <Field id="assign-c" label="Colaborador"><select id="assign-c" className={inputCls} value={collaboratorId} onChange={(e) => setCollaborator(e.target.value)}><option value="">Sem atribuição</option>{state.collaborators.filter((c) => c.status === "ativo").map((c) => <option key={c.id} value={c.id}>{c.name} · {c.matricula}</option>)}</select></Field>
      <Field id="assign-v" label="Veículo (opcional)"><select id="assign-v" className={inputCls} value={vehicleId} onChange={(e) => setVehicle(e.target.value)}><option value="">Sem veículo</option>{state.vehicles.filter((v) => v.status === "disponivel" || v.id === assignment?.vehicleId).map((v) => <option key={v.id} value={v.id}>{v.plate} · {v.model}</option>)}</select></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}<DialogFooter><Button variant="outline" onClick={() => setAssignment(null)}>Cancelar</Button><Button disabled={busy} onClick={assign}>{busy ? "Salvando…" : "Salvar atribuição"}</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
