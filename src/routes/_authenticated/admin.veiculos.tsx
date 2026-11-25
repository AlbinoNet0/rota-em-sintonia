import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search, Pencil, Archive, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { formatPlate, isValidPlate, normalizePlate } from "@/lib/registration-rules";
import { useServerFn } from "@tanstack/react-start";
import { type VehicleStatus } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { subrouteAdminQueryOptions } from "@/lib/admin-queries";
import { assignedVehicleRouteNames } from "@/features/collaborators/assigned-routes";
import { saveVehicle, setVehicleArchived } from "@/lib/operations.functions";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { VehiclePill, EmptyState, vehicleLabel } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/veiculos")({
  head: () => ({
    meta: [
      { title: "Veículos — Painel administrativo" },
      {
        name: "description",
        content: "Cadastro e acompanhamento dos veículos usados nas operações.",
      },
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
  const { data: state, loading, refresh } = useOperations();
  const {
    data: definitions,
    isPending: assignmentsLoading,
    isError: assignmentsError,
  } = useQuery(subrouteAdminQueryOptions());
  const routesByVehicle = useMemo(
    () =>
      new Map(
        state.vehicles.map((vehicle) => [
          vehicle.id,
          definitions ? assignedVehicleRouteNames(vehicle.id, definitions, state.routes) : [],
        ]),
      ),
    [state.vehicles, state.routes, definitions],
  );
  const saveCall = useServerFn(saveVehicle);
  const archiveCall = useServerFn(setVehicleArchived);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [archiveView, setArchiveView] = useState<"active" | "archived">("active");
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [pageError, setPageError] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<{ plate?: string; model?: string }>({});
  const list = state.vehicles.filter(
    (v) =>
      !!v.archivedAt === (archiveView === "archived") &&
      (v.plate + v.model).toLowerCase().includes(q.toLowerCase()),
  );
  const toggleArchive = async (vehicleId: string, archived: boolean) => {
    setArchiveBusy(true);
    setPageError("");
    try {
      const result = await archiveCall({ data: { vehicleId, archived: !archived } });
      if (!result.ok) {
        setPageError(result.message);
        return;
      }
      await refresh();
      if (archived) setArchiveView("active");
      toast.success(archived ? "Veículo restaurado" : "Veículo arquivado");
    } catch {
      setPageError("Não foi possível alterar o arquivamento do veículo. Tente novamente.");
    } finally {
      setArchiveBusy(false);
    }
  };

  const save = async () => {
    if (!form) return;
    const e: { plate?: string; model?: string } = {};
    if (!isValidPlate(form.plate)) e.plate = "Informe uma placa válida: ABC-1234 ou ABC-1D23.";
    else if (
      state.vehicles.some(
        (v) => normalizePlate(v.plate) === normalizePlate(form.plate) && v.id !== form.id,
      )
    )
      e.plate = "Placa já cadastrada.";
    if (!form.model.trim()) e.model = "Informe o modelo.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const result = await saveCall({
        data: {
          ...form,
          plate: formatPlate(form.plate),
          model: form.model.trim(),
          capacity: form.capacity.trim(),
        },
      });
      if (!result.ok) {
        setErrors({ plate: result.message });
        return;
      }
      await refresh();
      toast.success(form.id ? "Veículo atualizado" : "Veículo cadastrado");
      setForm(null);
    } catch {
      setErrors({ model: "Não foi possível salvar. Tente novamente." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Veículos"
        subtitle={<span className="flex items-center gap-2">Frota usada nas operações</span>}
        actions={
          <Button
            onClick={() => {
              setArchiveView("active");
              setErrors({});
              setForm({ plate: "", model: "", capacity: "", status: "disponivel" });
            }}
          >
            <Plus className="h-4 w-4" />
            Novo veículo
          </Button>
        }
      />
      <div role="group" aria-label="Área dos veículos" className="mb-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant={archiveView === "active" ? "secondary" : "outline"}
          aria-pressed={archiveView === "active"}
          onClick={() => setArchiveView("active")}
        >
          Ativos ({state.vehicles.filter((v) => !v.archivedAt).length})
        </Button>
        <Button
          type="button"
          variant={archiveView === "archived" ? "secondary" : "outline"}
          aria-pressed={archiveView === "archived"}
          onClick={() => setArchiveView("archived")}
        >
          Arquivados ({state.vehicles.filter((v) => !!v.archivedAt).length})
        </Button>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        Arquivar oculta o veículo das atribuições novas, sem apagar seus registros; você pode
        restaurá-lo depois.
      </p>
      {pageError && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {pageError}
        </p>
      )}
      <div className="relative mb-4 max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <label htmlFor="bv" className="sr-only">
          Buscar veículo
        </label>
        <input
          id="bv"
          className={inputCls + " pl-9"}
          placeholder="Buscar por placa ou modelo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando veículos…</p>
      ) : list.length === 0 ? (
        <EmptyState
          title={
            archiveView === "archived"
              ? "Nenhum veículo arquivado"
              : "Nenhum veículo ativo encontrado"
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((v) => {
            const linked = routesByVehicle.get(v.id) ?? [];
            return (
              <article key={v.id} className="card-surface p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-xl font-bold tracking-wide">{v.plate}</p>
                    <p className="text-sm text-muted-foreground">
                      {v.model} · {v.capacity || "—"}
                    </p>
                  </div>
                  <VehiclePill s={v.status} />
                </div>
                <div className="mt-4 border-t pt-3 text-sm">
                  <p className="font-semibold">Rotas atribuídas</p>
                  {assignmentsLoading ? (
                    <p className="text-muted-foreground">Verificando atribuições…</p>
                  ) : assignmentsError ? (
                    <p className="text-danger">Não foi possível consultar as atribuições.</p>
                  ) : linked.length ? (
                    <ul className="mt-2 space-y-1">
                      {linked.map((name, index) => (
                        <li
                          key={index + "-" + name}
                          className="break-words text-xs leading-relaxed"
                        >
                          {name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">Nenhuma</p>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setErrors({});
                      setForm({ ...v });
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={archiveBusy}
                    onClick={() => toggleArchive(v.id, !!v.archivedAt)}
                  >
                    {v.archivedAt ? (
                      <>
                        <ArchiveRestore className="h-4 w-4" />
                        Restaurar
                      </>
                    ) : (
                      <>
                        <Archive className="h-4 w-4" />
                        Arquivar
                      </>
                    )}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar veículo" : "Novo veículo"}</DialogTitle>
            <DialogDescription>
              Informações de identificação e situação dos veículos.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <Field label="Placa" id="v-pl" error={errors.plate} hint="Padrão antigo ou Mercosul">
                <input
                  id="v-pl"
                  aria-invalid={!!errors.plate}
                  aria-describedby={errors.plate ? "v-pl-err" : undefined}
                  maxLength={9}
                  autoCapitalize="characters"
                  className={inputCls}
                  value={form.plate}
                  onChange={(e) => setForm({ ...form, plate: formatPlate(e.target.value) })}
                />
              </Field>
              <Field label="Modelo" id="v-md" error={errors.model}>
                <input
                  id="v-md"
                  aria-invalid={!!errors.model}
                  className={inputCls}
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                />
              </Field>
              <Field label="Capacidade" id="v-cp">
                <input
                  id="v-cp"
                  className={inputCls}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                />
              </Field>
              <Field label="Situação" id="v-st">
                <select
                  id="v-st"
                  className={inputCls}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as VehicleStatus })}
                >
                  {Object.entries(vehicleLabel).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={save}>
              {busy ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
