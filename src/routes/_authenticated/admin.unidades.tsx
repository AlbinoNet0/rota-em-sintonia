import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { MapPin, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { UnitSearchInput, matchesUnitQuery } from "@/components/unit-autocomplete";
import { UnitLocationSearchMap } from "@/components/unit-location-search-map";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loadSubrouteAdminData, saveUnit } from "@/lib/subroutes.functions";

export const Route = createFileRoute("/_authenticated/admin/unidades")({
  head: () => ({ meta: [{ title: "Unidades — Painel administrativo" }, { name: "description", content: "Cadastro de unidades, endereços e geolocalização." }] }),
  component: UnitsPage,
});

type Unit = { id: string; name: string; address: string; lat: number; lng: number; active: boolean };
type Form = { id: string | null; name: string; address: string; lat?: number; lng?: number; active: boolean };

function UnitsPage() {
  const loadCall = useServerFn(loadSubrouteAdminData);
  const saveCall = useServerFn(saveUnit);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [form, setForm] = useState<Form | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const data = await loadCall();
      setUnits(data.units as Unit[]);
      setError("");
    } catch {
      setError("Não foi possível carregar as unidades. Verifique a conexão e tente novamente.");
    } finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  const visibleUnits = units.filter((unit) => unit.active !== showInactive);
  const filtered = visibleUnits.filter((unit) => (!selectedUnitId || unit.id === selectedUnitId) && matchesUnitQuery(unit, query));
  async function save() {
    if (!form) return;
    if (form.lat == null || form.lng == null) { setError("Marque a localização da unidade no mapa."); return; }
    setBusy(true); setError("");
    try {
      const result = await saveCall({ data: { ...form, lat: form.lat, lng: form.lng } });
      if (!result.ok) { setError(result.message); return; }
      await refresh(); setForm(null); toast.success(form.id ? "Unidade atualizada" : "Unidade cadastrada");
    } catch { setError("Não foi possível salvar a unidade. Tente novamente."); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeader title="Unidades" subtitle="Cadastre uma unidade uma vez e reutilize sua localização nas sub-rotas."
      actions={<Button onClick={() => { setError(""); setForm({ id: null, name: "", address: "", active: true }); }}><Plus className="h-4 w-4" />Nova unidade</Button>} />
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Button variant={showInactive ? "outline" : "secondary"} onClick={() => { setShowInactive(false); setSelectedUnitId(null); }}>Ativas ({units.filter((unit) => unit.active).length})</Button>
      <Button variant={showInactive ? "secondary" : "outline"} onClick={() => { setShowInactive(true); setSelectedUnitId(null); }}>Inativas ({units.filter((unit) => !unit.active).length})</Button>
      <div className="min-w-0 flex-1 sm:max-w-md"><UnitSearchInput id="search-units" ariaLabel="Buscar unidades" units={visibleUnits} value={query} selectedUnitId={selectedUnitId ?? undefined} placeholder="Buscar unidade por nome ou endereço" onValueChange={(text) => { setQuery(text); setSelectedUnitId(null); }} onSelect={(unit) => { setQuery(unit.name); setSelectedUnitId(unit.id); }} /></div>
    </div>
    {error && !form && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
    {loading ? <p className="text-sm text-muted-foreground">Carregando unidades…</p> : filtered.length === 0 ? <div className="card-surface border-2 border-black p-6 text-sm text-muted-foreground">Nenhuma unidade encontrada nesta lista.</div> : (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((unit) => <article key={unit.id} className="card-surface border-2 border-black bg-card p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{unit.name}</h2><p className="mt-1 text-sm text-muted-foreground">{unit.address}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${unit.active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{unit.active ? "Ativa" : "Inativa"}</span></div>
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{unit.lat.toFixed(6)}, {unit.lng.toFixed(6)}</p>
          <Button className="mt-4" size="sm" variant="outline" onClick={() => { setError(""); setForm({ ...unit }); }}><Pencil className="h-4 w-4" />Editar unidade</Button>
        </article>)}
      </div>
    )}
    <Dialog open={!!form} onOpenChange={(open) => !open && setForm(null)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto !border-2 !border-black sm:max-w-3xl">
        <DialogHeader><DialogTitle>{form?.id ? "Editar unidade" : "Nova unidade"}</DialogTitle><DialogDescription>Nome, endereço e posição usados nas paradas das sub-rotas.</DialogDescription></DialogHeader>
        {form && <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="unit-name" label="Nome"><input id="unit-name" className={inputCls} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
            <Field id="unit-address" label="Endereço"><input id="unit-address" className={inputCls} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></Field>
          </div>
          <Field id="unit-map" label="Geolocalização" hint={form.lat == null || form.lng == null ? "Clique no ponto exato da unidade no mapa." : `Selecionado: ${form.lat.toFixed(6)}, ${form.lng.toFixed(6)}`}>
            <UnitLocationSearchMap lat={form.lat} lng={form.lng} address={form.address} onSelect={({ lat, lng }) => setForm((current) => current ? { ...current, lat, lng } : null)} onPlaceSelect={({ lat, lng, address }) => setForm((current) => current ? { ...current, lat, lng, address: address ?? current.address } : null)} />
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />Unidade ativa para novas sub-rotas</label>
        </div>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button disabled={busy} onClick={save}>{busy ? "Salvando…" : "Salvar unidade"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
