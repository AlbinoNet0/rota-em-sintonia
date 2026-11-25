import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Plus,
  Pencil,
  ArrowRight,
  Search,
  UserRoundCheck,
  Archive,
  ArchiveRestore,
} from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { newPointId, type AppState, type Route as RouteData, type Point } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import {
  saveRoute,
  saveRouteSchedule,
  assignRoute as assignRouteFn,
  setRouteArchived,
} from "@/lib/operations.functions";
import { canAssignRoute, canEditRoute } from "@/lib/operation-rules";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { RoutePill, routeLabel, EmptyState } from "@/components/status";
import { PointEditor } from "@/components/point-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

type Periodicity = "none" | "daily" | "weekly";
type Form = {
  id?: string;
  scheduleId?: string | undefined;
  code: string;
  name: string;
  points: Point[];
  version?: number;
  periodicity: Periodicity;
  weekdays: number[];
  startsOn: string;
  endsOn: string;
  scheduledTime: string;
};
const weekdayLabels = [
  { day: 1, label: "Seg" },
  { day: 2, label: "Ter" },
  { day: 3, label: "Qua" },
  { day: 4, label: "Qui" },
  { day: 5, label: "Sex" },
  { day: 6, label: "Sáb" },
  { day: 7, label: "Dom" },
];
function todayLocal() {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}
function scheduledDateLabel(value: string) {
  return new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}
function formFromRoute(route: RouteData): Form {
  const recurrence = route.recurrence;
  return {
    id: route.id,
    scheduleId: recurrence?.id,
    version: route.version,
    code: route.code,
    name: route.name,
    points: route.points.map((p) => ({ ...p })),
    periodicity:
      !recurrence || !recurrence.active
        ? "none"
        : recurrence.weekdays.length === 7
          ? "daily"
          : "weekly",
    weekdays: recurrence?.weekdays ?? [1, 2, 3, 4, 5],
    startsOn: recurrence?.startsOn ?? todayLocal(),
    endsOn: recurrence?.endsOn ?? "",
    scheduledTime: recurrence?.scheduledTime ?? "08:00",
  };
}
export function RouteExecutionsPanel({ embedded = false }: { embedded?: boolean }) {
  const { data, loading, error: loadError, refresh } = useOperations();
  const state = data as AppState;
  const saveRouteCall = useServerFn(saveRoute);
  const assignCall = useServerFn(assignRouteFn);
  const saveScheduleCall = useServerFn(saveRouteSchedule);
  const archiveRouteCall = useServerFn(setRouteArchived);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("todos");
  const [archiveView, setArchiveView] = useState<"active" | "archived">("active");
  const [view, setView] = useState<"definitions" | "occurrences">(
    embedded ? "occurrences" : "definitions",
  );
  const [form, setForm] = useState<Form | null>(null);
  const [assignment, setAssignment] = useState<RouteData | null>(null);
  const [collaboratorId, setCollaborator] = useState("");
  const [vehicleId, setVehicle] = useState("");
  const [error, setError] = useState("");
  const list = state.routes.filter(
    (r) =>
      !!r.archivedAt === (archiveView === "archived") &&
      (status === "todos" || status === r.status) &&
      (view === "occurrences" ? !!r.scheduledAt : !r.scheduledAt) &&
      `${r.code} ${r.name}`.toLowerCase().includes(q.toLowerCase()),
  );
  async function save() {
    if (!form) return;
    if (form.id && !canEditRoute(state, form.id)) {
      setError("Esta execução já começou. Altere a sequência pelo acompanhamento da rota.");
      return;
    }
    if (!form.code.trim() || !form.name.trim()) {
      setError("Informe o código e o nome da rota.");
      return;
    }
    if (form.periodicity === "weekly" && !form.weekdays.length) {
      setError("Selecione ao menos um dia da semana.");
      return;
    }
    if (
      form.periodicity !== "none" &&
      (!form.startsOn || !form.scheduledTime || (form.endsOn && form.endsOn < form.startsOn))
    ) {
      setError("Revise as datas e o horário da periodicidade.");
      return;
    }
    if (
      state.routes.some(
        (r) => r.code.toLowerCase() === form.code.trim().toLowerCase() && r.id !== form.id,
      )
    ) {
      setError("Este código já pertence a outra rota.");
      return;
    }
    if (
      !form.points.length ||
      form.points.some(
        (p) =>
          !p.name.trim() ||
          !p.address.trim() ||
          p.lat == null ||
          p.lng == null ||
          !Number.isFinite(p.lat) ||
          !Number.isFinite(p.lng),
      )
    ) {
      setError("Preencha nome e endereço e marque uma localização válida no mapa para cada ponto.");
      return;
    }
    setBusy(true);
    try {
      const result = await saveRouteCall({
        data: {
          id: form.id,
          expectedVersion: form.version,
          code: form.code.trim(),
          name: form.name.trim(),
          points: form.points.map((p) => ({
            ...p,
            name: p.name.trim(),
            address: p.address.trim(),
            lat: p.lat!,
            lng: p.lng!,
          })),
        },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (form.periodicity !== "none" || form.scheduleId) {
        const scheduleResult = await saveScheduleCall({
          data: {
            routeId: result.route.id,
            active: form.periodicity !== "none",
            weekdays:
              form.periodicity === "daily" || !form.weekdays.length
                ? [1, 2, 3, 4, 5, 6, 7]
                : form.weekdays,
            startsOn: form.startsOn,
            endsOn: form.endsOn || null,
            scheduledTime: form.scheduledTime,
          },
        });
        if (!scheduleResult.ok) {
          setForm({ ...form, id: result.route.id, version: result.route.version });
          setError(`A rota foi salva, mas a periodicidade não: ${scheduleResult.message}`);
          return;
        }
      }
      await refresh();
      setForm(null);
      toast.success(
        "Rota e periodicidade salvas; as próximas execuções serão criadas automaticamente",
      );
    } catch {
      setError("Não foi possível salvar a rota. Verifique a conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  async function toggleArchive(route: RouteData) {
    setBusy(true);
    setError("");
    try {
      const result = await archiveRouteCall({
        data: { routeId: route.id, archived: !route.archivedAt },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await refresh();
      if (route.archivedAt) setArchiveView("active");
      toast.success(
        route.archivedAt
          ? "Rota restaurada"
          : "Rota arquivada; eventos e atribuições foram preservados",
      );
    } catch {
      setError("Não foi possível alterar o arquivamento da rota. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function assign() {
    if (!assignment) return;
    if (
      !canAssignRoute(state, assignment.id, collaboratorId || undefined, vehicleId || undefined)
    ) {
      setError(
        "A atribuição não está mais disponível. Confira o estado da rota, do colaborador e do veículo.",
      );
      return;
    }
    setBusy(true);
    try {
      const result = await assignCall({
        data: {
          routeId: assignment.id,
          collaboratorId: collaboratorId || null,
          vehicleId: vehicleId || null,
        },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await refresh();
      setAssignment(null);
      toast.success("Atribuição salva; o aplicativo recebe a rota na próxima sincronização");
    } catch {
      setError("Não foi possível salvar a atribuição. Verifique a conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        title={embedded ? "Execuções e rotas avulsas" : "Rotas e atribuições"}
        subtitle={
          embedded
            ? "Acompanhe execuções programadas, atribuições específicas e rotas avulsas; as rotas-mãe e suas sub-rotas são gerenciadas na primeira seção."
            : "Definição, sequência de pontos e atribuições"
        }
        actions={
          <Button
            onClick={() => {
              setArchiveView("active");
              setError("");
              setForm({
                code: "",
                name: "",
                points: [{ id: newPointId(), name: "", address: "" }],
                periodicity: "none",
                weekdays: [1, 2, 3, 4, 5],
                startsOn: todayLocal(),
                endsOn: "",
                scheduledTime: "08:00",
              });
            }}
          >
            <Plus />
            Nova rota avulsa
          </Button>
        }
      />
      <div className="mb-6 flex flex-wrap gap-3">
        <select
          aria-label="Visão das rotas"
          className={inputCls + " sm:w-auto"}
          value={view}
          onChange={(e) => setView(e.target.value as "definitions" | "occurrences")}
        >
          <option value="definitions">Definições e rotas avulsas</option>
          <option value="occurrences">Execuções programadas</option>
        </select>
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            aria-label="Buscar rota"
            className={inputCls + " pl-9"}
            placeholder="Buscar por código ou nome"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          aria-label="Filtrar estado da rota"
          className={inputCls + " sm:w-auto"}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="todos">Todos os estados</option>
          {Object.entries(routeLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div role="group" aria-label="Área das rotas" className="mb-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant={archiveView === "active" ? "secondary" : "outline"}
          aria-pressed={archiveView === "active"}
          onClick={() => setArchiveView("active")}
        >
          Ativas ({state.routes.filter((r) => !r.archivedAt).length})
        </Button>
        <Button
          type="button"
          variant={archiveView === "archived" ? "secondary" : "outline"}
          aria-pressed={archiveView === "archived"}
          onClick={() => setArchiveView("archived")}
        >
          Arquivadas ({state.routes.filter((r) => !!r.archivedAt).length})
        </Button>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        Arquivar oculta a rota da lista ativa sem apagar eventos ou atribuições; ela pode ser
        restaurada quando necessário.
      </p>
      {loadError && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {loadError}
        </p>
      )}
      {error && !form && !assignment && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando rotas da base operacional…</p>
      ) : !list.length ? (
        <EmptyState
          title={
            archiveView === "archived" ? "Nenhuma rota arquivada" : "Nenhuma rota ativa encontrada"
          }
          text="Ajuste a busca ou os filtros."
        />
      ) : (
        <div className="divide-y divide-foreground/15 rounded-xl border-2 border-foreground/50 bg-card px-4 shadow-sm">
          {list.map((r) => {
            const editable = !r.archivedAt && !r.scheduledAt && canEditRoute(state, r.id);
            const recurrenceLabel = r.recurrence
              ? `${
                  r.archivedAt
                    ? "Periodicidade suspensa (rota arquivada)"
                    : r.recurrence.active
                      ? r.recurrence.weekdays.length === 7
                        ? "Diária"
                        : `Semanal · ${r.recurrence.weekdays
                            .map((day) => weekdayLabels.find((item) => item.day === day)?.label)
                            .filter(Boolean)
                            .join(", ")}`
                      : "Periodicidade pausada"
                } · ${r.recurrence.scheduledTime}`
              : null;
            return (
              <article key={r.id} className="flex flex-wrap items-center gap-4 py-5">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-accent-strong">{r.code}</span>
                    <RoutePill s={r.status} />
                  </div>
                  <h2 className="text-lg font-semibold">{r.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {r.points.length} pontos ·{" "}
                    {state.collaborators.find((c) => c.id === r.collaboratorId)?.name ??
                      "Sem colaborador"}{" "}
                    · {state.vehicles.find((v) => v.id === r.vehicleId)?.plate ?? "Sem veículo"}
                  </p>
                  {recurrenceLabel && (
                    <p className="mt-1 text-sm font-medium text-primary">
                      Periodicidade: {recurrenceLabel}
                      {r.recurrence?.endsOn
                        ? ` · até ${new Date(`${r.recurrence.endsOn}T12:00:00`).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                        : ""}
                    </p>
                  )}
                  {r.scheduledAt && (
                    <p className="mt-1 text-sm font-medium text-primary">
                      Execução programada: {scheduledDateLabel(r.scheduledAt)}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {editable && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Editar definição e periodicidade"
                        aria-label={`Editar ${r.code}`}
                        onClick={() => {
                          setError("");
                          setForm(formFromRoute(r));
                        }}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setError("");
                          setAssignment(r);
                          setCollaborator(r.collaboratorId ?? "");
                          setVehicle(r.vehicleId ?? "");
                        }}
                      >
                        <UserRoundCheck />
                        Atribuir
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => toggleArchive(r)}
                  >
                    {r.archivedAt ? (
                      <>
                        <ArchiveRestore />
                        Restaurar
                      </>
                    ) : (
                      <>
                        <Archive />
                        Arquivar
                      </>
                    )}
                  </Button>
                  <Button variant="secondary" asChild>
                    <Link to="/admin/rotas/$id" params={{ id: r.id }}>
                      Acompanhar
                      <ArrowRight />
                    </Link>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Dialog open={!!form} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar rota" : "Nova rota"}</DialogTitle>
            <DialogDescription>Definição e sequência dos pontos da rota</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="route-code" label="Código (até 4 dígitos)">
                  <input
                    id="route-code"
                    maxLength={7}
                    placeholder="RT-0001"
                    className={inputCls}
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  />
                </Field>
                <Field id="route-name" label="Nome da rota">
                  <input
                    id="route-name"
                    className={inputCls}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </Field>
              </div>
              <Field id="route-periodicity" label="Periodicidade">
                <select
                  id="route-periodicity"
                  className={inputCls}
                  value={form.periodicity}
                  onChange={(e) => setForm({ ...form, periodicity: e.target.value as Periodicity })}
                >
                  <option value="none">Uma execução</option>
                  <option value="daily">Todos os dias</option>
                  <option value="weekly">Dias selecionados da semana</option>
                </select>
              </Field>
              {form.periodicity !== "none" && (
                <>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field id="route-starts-on" label="Iniciar em">
                      <input
                        id="route-starts-on"
                        type="date"
                        className={inputCls}
                        value={form.startsOn}
                        onChange={(e) => setForm({ ...form, startsOn: e.target.value })}
                      />
                    </Field>
                    <Field id="route-ends-on" label="Encerrar em (opcional)">
                      <input
                        id="route-ends-on"
                        type="date"
                        className={inputCls}
                        value={form.endsOn}
                        min={form.startsOn}
                        onChange={(e) => setForm({ ...form, endsOn: e.target.value })}
                      />
                    </Field>
                    <Field id="route-time" label="Horário previsto">
                      <input
                        id="route-time"
                        type="time"
                        className={inputCls}
                        value={form.scheduledTime}
                        onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })}
                      />
                    </Field>
                  </div>
                  {form.periodicity === "weekly" && (
                    <fieldset>
                      <legend className="mb-2 text-sm font-medium">Dias da semana</legend>
                      <div className="flex flex-wrap gap-3">
                        {weekdayLabels.map((item) => (
                          <label
                            key={item.day}
                            className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={form.weekdays.includes(item.day)}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  weekdays: e.target.checked
                                    ? [...form.weekdays, item.day].sort((a, b) => a - b)
                                    : form.weekdays.filter((day) => day !== item.day),
                                })
                              }
                            />
                            {item.label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <p className="text-xs text-muted-foreground">
                    As execuções programadas serão criadas automaticamente para as próximas duas
                    semanas, no horário de Brasília.
                  </p>
                </>
              )}
              {form.scheduleId && form.periodicity === "none" && (
                <p className="text-xs text-muted-foreground">
                  A pausa impede novas gerações. Execuções já criadas continuam na agenda do
                  colaborador.
                </p>
              )}
              <h3 className="font-semibold">Sequência de pontos</h3>
              <PointEditor
                points={form.points}
                onChange={(points) => setForm({ ...form, points })}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={save}>
              {busy ? "Salvando…" : "Salvar rota"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!assignment} onOpenChange={(open) => !open && setAssignment(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Atribuir {assignment?.code}</DialogTitle>
            <DialogDescription>{assignment?.name}</DialogDescription>
          </DialogHeader>
          <Field id="assign-c" label="Colaborador">
            <select
              id="assign-c"
              className={inputCls}
              value={collaboratorId}
              onChange={(e) => setCollaborator(e.target.value)}
            >
              <option value="">Sem atribuição</option>
              {state.collaborators
                .filter((c) => c.status === "ativo")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.matricula}
                  </option>
                ))}
            </select>
          </Field>
          <Field id="assign-v" label="Veículo (opcional)">
            <select
              id="assign-v"
              className={inputCls}
              value={vehicleId}
              onChange={(e) => setVehicle(e.target.value)}
            >
              <option value="">Sem veículo</option>
              {state.vehicles
                .filter(
                  (v) =>
                    (!v.archivedAt && v.status === "disponivel") || v.id === assignment?.vehicleId,
                )
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} · {v.model}
                  </option>
                ))}
            </select>
          </Field>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignment(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={assign}>
              {busy ? "Salvando…" : "Salvar atribuição"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
