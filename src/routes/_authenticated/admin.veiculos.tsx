import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Search, Pencil } from "lucide-react";
import { toast } from "sonner";
import { formatPlate, isValidPlate, normalizePlate } from "@/lib/registration-rules";
import { useStore, type VehicleStatus } from "@/lib/store";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { VehiclePill, EmptyState, DemoTag, vehicleLabel } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/veiculos")({
  head: () => ({
    meta: [
      { title: "Veículos — Painel administrativo" },
      { name: "description", content: "Cadastro e acompanhamento dos veículos usados nas operações." },
      { property: "og:title", content: "Veículos — Painel administrativo" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: "Cadastro e acompanhamento de veículos." },
    ],
  }),
  component: Page,
});

type Form = { id?: string; plate: string; model: string; capacity: string; status: VehicleStatus };

function Page() {
  const { state, upsertVehicle } = useStore();
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<{ plate?: string; model?: string }>({});
  const list = state.vehicles.filter((v) => (v.plate + v.model).toLowerCase().includes(q.toLowerCase()));

  const save = () => {
    if (!form) return;
    const e: { plate?: string; model?: string } = {};
    if (!isValidPlate(form.plate)) e.plate = "Informe uma placa válida: ABC-1234 ou ABC-1D23.";
    else if (state.vehicles.some((v) => normalizePlate(v.plate) === normalizePlate(form.plate) && v.id !== form.id)) e.plate = "Placa já cadastrada.";
    if (!form.model.trim()) e.model = "Informe o modelo.";
    setErrors(e);
    if (Object.keys(e).length) return;
    upsertVehicle({ ...form, plate: formatPlate(form.plate), model: form.model.trim(), capacity: form.capacity.trim() });
    toast.success(form.id ? "Veículo atualizado (demonstração)" : "Veículo cadastrado (demonstração)");
    setForm(null);
  };

  return (
    <>
      <PageHeader title="Veículos" subtitle={<span className="flex items-center gap-2">Frota usada nas operações <DemoTag /></span>}
        actions={<Button onClick={() => { setErrors({}); setForm({ plate: "", model: "", capacity: "", status: "disponivel" }); }}><Plus className="h-4 w-4" />Novo veículo</Button>} />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <label htmlFor="bv" className="sr-only">Buscar veículo</label>
        <input id="bv" className={inputCls + " pl-9"} placeholder="Buscar por placa ou modelo" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.length === 0 ? <EmptyState title="Nenhum veículo encontrado" /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((v) => {
            const linked = state.routes.filter((r) => r.vehicleId === v.id && r.status !== "finalizada");
            return (
              <article key={v.id} className="card-surface p-5">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="font-display text-xl font-bold tracking-wide">{v.plate}</p><p className="text-sm text-muted-foreground">{v.model} · {v.capacity || "—"}</p></div>
                  <VehiclePill s={v.status} />
                </div>
                <div className="mt-4 border-t pt-3 text-sm">
                  <p className="font-semibold">Rotas vinculadas</p>
                  <p className="text-muted-foreground">{linked.length ? linked.map((r) => `${r.code} ${r.name}`).join(" · ") : "Nenhuma rota vinculada"}</p>
                </div>
                <Button size="sm" variant="outline" className="mt-4" onClick={() => { setErrors({}); setForm({ ...v }); }}><Pencil className="h-4 w-4" />Editar</Button>
              </article>
            );
          })}
        </div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Editar veículo" : "Novo veículo"}</DialogTitle><DialogDescription>Informações fictícias para demonstração.</DialogDescription></DialogHeader>
          {form && (
            <div className="space-y-4">
              <Field label="Placa" id="v-pl" error={errors.plate} hint="Padrão antigo ou Mercosul"><input id="v-pl" aria-invalid={!!errors.plate} aria-describedby={errors.plate ? "v-pl-err" : undefined} maxLength={9} autoCapitalize="characters" className={inputCls} value={form.plate} onChange={(e) => setForm({ ...form, plate: formatPlate(e.target.value) })} /></Field>
              <Field label="Modelo" id="v-md" error={errors.model}><input id="v-md" aria-invalid={!!errors.model} className={inputCls} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></Field>
              <Field label="Capacidade" id="v-cp"><input id="v-cp" className={inputCls} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></Field>
              <Field label="Situação" id="v-st"><select id="v-st" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as VehicleStatus })}>{Object.entries(vehicleLabel).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
