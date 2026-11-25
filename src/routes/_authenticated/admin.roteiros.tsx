import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RouteExecutionsPanel } from "@/features/routes/route-executions-panel";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Route as RouteIcon,
  UserRoundCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { UnitPicker } from "@/components/unit-autocomplete";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  assignRouteGroup,
  assignSubroute,
  saveRouteGroup,
  saveSubroute,
} from "@/lib/subroutes.functions";
import {
  subrouteAdminQueryOptions,
  SUBROUTE_ADMIN_QUERY_KEY,
  COLLABORATOR_ASSIGNMENTS_QUERY_KEY,
} from "@/lib/admin-queries";
import { OPERATIONS_KEY } from "@/lib/use-operations";

export const Route = createFileRoute("/_authenticated/admin/roteiros")({
  head: () => ({
    meta: [
      { title: "Rotas — Painel administrativo" },
      {
        name: "description",
        content: "Gestão integrada de rotas-mãe, sub-rotas, execuções e atribuições.",
      },
    ],
  }),
  component: RouteGroupsPage,
});

type Unit = { id: string; name: string; address: string; active: boolean };
type Collaborator = { id: string; name: string; matricula: string; status: string };
type Vehicle = {
  id: string;
  plate: string;
  model: string;
  status: string;
  archived_at: string | null;
};
type RouteGroup = {
  id: string;
  code: string;
  name: string;
  collaborator_id: string | null;
  vehicle_id: string | null;
  active: boolean;
};
type Stop = {
  id: string;
  unitId: string;
  arrivalTime: string | null;
  departureTime: string | null;
};
type Subroute = {
  id: string;
  code: string;
  route_group_id: string;
  name: string;
  weekdays: number[];
  starts_on: string;
  ends_on: string | null;
  active: boolean;
  collaborator_override_id: string | null;
};
type StopRow = {
  id: string;
  subroute_id: string;
  unit_id: string | null;
  position: number;
  arrival_time: string | null;
  departure_time: string | null;
};
type SubrouteForm = {
  id: string | null;
  routeGroupId: string;
  name: string;
  weekdays: number[];
  startsOn: string;
  endsOn: string;
  active: boolean;
  stops: Stop[];
};

const days = [
  { id: 1, label: "Segunda" },
  { id: 2, label: "Terça" },
  { id: 3, label: "Quarta" },
  { id: 4, label: "Quinta" },
  { id: 5, label: "Sexta" },
  { id: 6, label: "Sábado" },
];
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
const newStop = (): Stop => ({
  id: `s${crypto.randomUUID().replaceAll("-", "")}`,
  unitId: "",
  arrivalTime: null,
  departureTime: null,
});
const timeValue = (value: string | null | undefined) => (value ? value.slice(0, 5) : null);
const stopFieldCls = `${inputCls} !border-2 !border-black focus-visible:!ring-black/30`;
const normalizeStops = (stops: Stop[]) =>
  stops.map((stop, index) => ({
    ...stop,
    arrivalTime: index === 0 ? null : stop.arrivalTime,
    departureTime: index === stops.length - 1 ? null : stop.departureTime,
  }));

function RouteGroupsPage() {
  const queryClient = useQueryClient();
  const { data, isPending: loading, isError: loadFailed } = useQuery(subrouteAdminQueryOptions());
  const actionLock = useRef(false);
  const saveGroupCall = useServerFn(saveRouteGroup);
  const saveSubrouteCall = useServerFn(saveSubroute);
  const assignGroupCall = useServerFn(assignRouteGroup);
  const assignSubrouteCall = useServerFn(assignSubroute);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const groups = (data?.routeGroups ?? []) as RouteGroup[];
  const subroutes = (data?.subroutes ?? []) as Subroute[];
  const stops = (data?.stops ?? []) as StopRow[];
  const units = (data?.units ?? []) as Unit[];
  const collaborators = (data?.collaborators ?? []) as Collaborator[];
  const vehicles = (data?.vehicles ?? []) as Vehicle[];
  const [groupForm, setGroupForm] = useState<{
    id: string | null;
    code: string;
    name: string;
  } | null>(null);
  const [subrouteForm, setSubrouteForm] = useState<SubrouteForm | null>(null);
  const [assignment, setAssignment] = useState<{
    kind: "route" | "subroute";
    id: string;
    title: string;
    collaboratorId: string;
    vehicleId?: string;
  } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [section, setSection] = useState<"structure" | "executions">("structure");

  async function refresh() {
    // The same snapshot also feeds Units and the overview; invalidate after edits.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SUBROUTE_ADMIN_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY }),
      queryClient.invalidateQueries({ queryKey: COLLABORATOR_ASSIGNMENTS_QUERY_KEY }),
    ]);
  }

  const unitMap = useMemo(() => new Map(units.map((unit) => [unit.id, unit])), [units]);
  const collaboratorMap = useMemo(
    () => new Map(collaborators.map((person) => [person.id, person])),
    [collaborators],
  );
  const vehicleMap = useMemo(
    () => new Map(vehicles.map((vehicle) => [vehicle.id, vehicle])),
    [vehicles],
  );

  function openSubroute(group: RouteGroup, current?: Subroute) {
    const currentStops = current
      ? stops
          .filter((stop) => stop.subroute_id === current.id)
          .sort((a, b) => a.position - b.position)
          .map((stop) => ({
            id: stop.id,
            unitId: stop.unit_id ?? "",
            arrivalTime: timeValue(stop.arrival_time),
            departureTime: timeValue(stop.departure_time),
          }))
      : [newStop(), newStop()];
    setError("");
    setSubrouteForm({
      id: current?.id ?? null,
      routeGroupId: group.id,
      name: current?.name ?? "",
      weekdays: current?.weekdays ?? [1, 2, 3, 4, 5, 6],
      startsOn: current?.starts_on ?? today(),
      endsOn: current?.ends_on ?? "",
      active: current?.active ?? true,
      stops: currentStops,
    });
  }

  async function saveGroup() {
    if (actionLock.current || !groupForm) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await saveGroupCall({ data: groupForm });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await refresh();
      setGroupForm(null);
      toast.success(groupForm.id ? "Rota atualizada" : "Rota criada");
    } catch {
      setError("Não foi possível salvar a rota.");
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  async function saveSubrouteDefinition() {
    if (actionLock.current || !subrouteForm) return;
    const available = new Set(units.filter((unit) => unit.active).map((unit) => unit.id));
    if (subrouteForm.stops.some((stop) => !stop.unitId || !available.has(stop.unitId))) {
      setError(
        "Existem unidades pendentes. Selecione as unidades restantes antes de salvar a edição.",
      );
      return;
    }
    actionLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await saveSubrouteCall({
        data: {
          id: subrouteForm.id,
          routeGroupId: subrouteForm.routeGroupId,
          name: subrouteForm.name.trim(),
          weekdays: subrouteForm.weekdays,
          startsOn: subrouteForm.startsOn,
          endsOn: subrouteForm.endsOn || null,
          active: subrouteForm.active,
          stops: subrouteForm.stops,
        },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await refresh();
      setSubrouteForm(null);
      toast.success("Sub-rota e sequência de unidades salvas");
    } catch {
      setError("Não foi possível salvar a sub-rota. Revise os horários e a sequência.");
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  async function saveAssignment() {
    if (actionLock.current || !assignment) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result =
        assignment.kind === "route"
          ? await assignGroupCall({
              data: {
                routeGroupId: assignment.id,
                collaboratorId: assignment.collaboratorId || null,
                vehicleId: assignment.vehicleId || null,
              },
            })
          : await assignSubrouteCall({
              data: {
                subrouteId: assignment.id,
                collaboratorId: assignment.collaboratorId || null,
              },
            });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      await refresh();
      setAssignment(null);
      toast.success(
        assignment.kind === "route"
          ? "A rota e as sub-rotas herdadas foram atualizadas"
          : assignment.collaboratorId
            ? "Atribuição individual salva"
            : "Sub-rota voltou a herdar a atribuição da rota",
      );
    } catch {
      setError("Não foi possível salvar a atribuição.");
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  const activePeople = collaborators.filter((person) => person.status === "ativo");
  const availableVehicles = vehicles.filter(
    (vehicle) =>
      (vehicle.status === "disponivel" && !vehicle.archived_at) ||
      vehicle.id === assignment?.vehicleId,
  );

  return (
    <>
      <PageHeader
        title="Rotas"
        subtitle="Gerencie em um só lugar a estrutura das rotas, seus responsáveis, as execuções e o histórico."
      />
      <div
        role="tablist"
        aria-label="Áreas de gestão de rotas"
        className="mb-7 grid gap-2 rounded-xl border-2 border-foreground/50 bg-card p-2 shadow-sm sm:grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          id="route-structure-tab"
          aria-controls="route-structure-panel"
          aria-selected={section === "structure"}
          onClick={() => {
            setSection("structure");
            setError("");
            setGroupForm(null);
            setSubrouteForm(null);
            setAssignment(null);
          }}
          className={`rounded-lg px-4 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${section === "structure" ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground hover:bg-muted"}`}
        >
          <span className="block">Rotas-mãe e sub-rotas</span>
          <span
            className={`mt-1 block text-xs font-normal ${section === "structure" ? "text-primary-foreground/80" : "text-muted-foreground"}`}
          >
            Estrutura, unidades, horários e atribuição padrão
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="route-executions-tab"
          aria-controls="route-executions-panel"
          aria-selected={section === "executions"}
          onClick={() => {
            setSection("executions");
            setError("");
            setGroupForm(null);
            setSubrouteForm(null);
            setAssignment(null);
          }}
          className={`rounded-lg px-4 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${section === "executions" ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground hover:bg-muted"}`}
        >
          <span className="block">Execuções e rotas avulsas</span>
          <span
            className={`mt-1 block text-xs font-normal ${section === "executions" ? "text-primary-foreground/80" : "text-muted-foreground"}`}
          >
            Acompanhamento, histórico e atribuições por execução
          </span>
        </button>
      </div>
      {section === "structure" ? (
        <section role="tabpanel" id="route-structure-panel" aria-labelledby="route-structure-tab">
          <PageHeader
            title="Rotas-mãe e sub-rotas"
            subtitle="A atribuição da rota-mãe é herdada pelas sub-rotas, salvo exceções individuais."
            actions={
              <Button
                onClick={() => {
                  setError("");
                  setGroupForm({ id: null, code: "", name: "" });
                }}
              >
                <Plus className="h-4 w-4" />
                Nova rota-mãe
              </Button>
            }
          />
          {(error || loadFailed) && !groupForm && !subrouteForm && !assignment && (
            <div role="alert" className="mb-4 text-sm text-danger">
              {error || "Não foi possível carregar rotas e sub-rotas. Verifique a conexão."}{" "}
              <Button size="sm" variant="outline" onClick={() => void refresh()}>
                Tentar novamente
              </Button>
            </div>
          )}
          {loading ? (
            <p className="text-sm text-muted-foreground">Carregando rotas e sub-rotas…</p>
          ) : groups.length === 0 ? (
            <div className="card-surface p-6">
              <p className="font-medium">Nenhuma rota configurada com sub-rotas ainda.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Cadastre primeiro as unidades na aba Unidades e depois crie a rota principal.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((group) => {
                const children = subroutes.filter(
                  (subroute) => subroute.route_group_id === group.id,
                );
                const defaultPerson = group.collaborator_id
                  ? collaboratorMap.get(group.collaborator_id)
                  : null;
                return (
                  <article
                    key={group.id}
                    className="card-surface overflow-hidden border-2 border-foreground/50 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start gap-4 p-5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <RouteIcon className="h-4 w-4 text-primary" />
                          <span className="text-xs font-bold text-primary">{group.code}</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                            {children.length} sub-rota(s)
                          </span>
                        </div>
                        <h2 className="mt-1 text-lg font-semibold">{group.name}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Atribuição padrão:{" "}
                          {defaultPerson
                            ? `${defaultPerson.name} · ${defaultPerson.matricula}`
                            : "Sem colaborador"}{" "}
                          · Veículo:{" "}
                          {group.vehicle_id
                            ? (vehicleMap.get(group.vehicle_id)?.plate ?? "—")
                            : "Sem veículo"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() =>
                            setGroupForm({ id: group.id, code: group.code, name: group.name })
                          }
                        >
                          <Pencil className="h-4 w-4" />
                          Editar
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() =>
                            setAssignment({
                              kind: "route",
                              id: group.id,
                              title: `${group.code} · ${group.name}`,
                              collaboratorId: group.collaborator_id ?? "",
                              vehicleId: group.vehicle_id ?? "",
                            })
                          }
                        >
                          <Users className="h-4 w-4" />
                          Atribuir rota
                        </Button>
                        <Button onClick={() => openSubroute(group)}>
                          <Plus className="h-4 w-4" />
                          Adicionar sub-rota
                        </Button>
                      </div>
                    </div>
                    <div className="border-t">
                      <Button
                        variant="ghost"
                        className="w-full justify-between rounded-none px-5"
                        onClick={() => setExpanded(expanded === group.id ? null : group.id)}
                        aria-expanded={expanded === group.id}
                      >
                        <span className="flex items-center gap-2">
                          <CalendarDays className="h-4 w-4" />
                          Agenda e atribuições das sub-rotas
                        </span>
                        {expanded === group.id ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </Button>
                      {expanded === group.id && (
                        <div className="divide-y border-t">
                          {children.length === 0 ? (
                            <p className="p-5 text-sm text-muted-foreground">
                              Adicione sub-rotas com unidades, dias e horários.
                            </p>
                          ) : (
                            children.map((subroute) => {
                              const sequence = stops
                                .filter((stop) => stop.subroute_id === subroute.id)
                                .sort((a, b) => a.position - b.position);
                              const override = subroute.collaborator_override_id
                                ? collaboratorMap.get(subroute.collaborator_override_id)
                                : null;
                              const effective = override ?? defaultPerson;
                              return (
                                <section
                                  key={subroute.id}
                                  className="flex flex-wrap items-start gap-4 p-5"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-bold text-primary">
                                        {subroute.code}
                                      </span>
                                      <h3 className="font-semibold">{subroute.name}</h3>
                                      {!subroute.active && (
                                        <span className="rounded-full border border-warning/50 bg-warning/10 px-2 py-0.5 text-xs text-warning">
                                          Inativa
                                        </span>
                                      )}
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-xs ${subroute.collaborator_override_id ? "bg-accent/30 text-accent-foreground" : "bg-primary/10 text-primary"}`}
                                      >
                                        {subroute.collaborator_override_id
                                          ? "Atribuição individual"
                                          : "Herdada da rota"}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                      {subroute.weekdays
                                        .map((day) => days.find((item) => item.id === day)?.label)
                                        .filter(Boolean)
                                        .join(" · ")}{" "}
                                      · Válida desde{" "}
                                      {new Date(
                                        `${subroute.starts_on}T12:00:00`,
                                      ).toLocaleDateString("pt-BR", {
                                        timeZone: "America/Sao_Paulo",
                                      })}
                                      {subroute.ends_on
                                        ? ` até ${new Date(`${subroute.ends_on}T12:00:00`).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                                        : ""}
                                    </p>
                                    <p className="mt-1 text-sm">
                                      Responsável efetivo:{" "}
                                      {effective
                                        ? `${effective.name} · ${effective.matricula}`
                                        : "Sem atribuição"}
                                    </p>
                                    <ol className="mt-3 space-y-1 text-sm text-muted-foreground">
                                      {sequence.map((stop, index) => {
                                        const unit =
                                          stop.unit_id == null
                                            ? undefined
                                            : unitMap.get(stop.unit_id);
                                        return (
                                          <li
                                            key={`${stop.id}-${index}`}
                                            className="flex flex-wrap gap-x-2"
                                          >
                                            <span className="font-medium text-foreground">
                                              {index + 1}. {unit?.name ?? "—"}
                                            </span>
                                            <span>
                                              {index === 0
                                                ? `Saída ${timeValue(stop.departure_time) ?? "—"}`
                                                : index === sequence.length - 1
                                                  ? `Chegada ${timeValue(stop.arrival_time) ?? "—"}`
                                                  : `Chegada ${timeValue(stop.arrival_time) ?? "—"} · saída ${timeValue(stop.departure_time) ?? "—"}`}
                                            </span>
                                          </li>
                                        );
                                      })}
                                    </ol>
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => openSubroute(group, subroute)}
                                    >
                                      <Pencil className="h-4 w-4" />
                                      Editar sub-rota
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setAssignment({
                                          kind: "subroute",
                                          id: subroute.id,
                                          title: `${subroute.code} · ${subroute.name}`,
                                          collaboratorId: subroute.collaborator_override_id ?? "",
                                        })
                                      }
                                    >
                                      <UserRoundCheck className="h-4 w-4" />
                                      {subroute.collaborator_override_id
                                        ? "Alterar exceção"
                                        : "Atribuir só esta"}
                                    </Button>
                                  </div>
                                </section>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <Dialog open={!!groupForm} onOpenChange={(open) => !open && setGroupForm(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {groupForm?.id ? "Editar rota principal" : "Nova rota principal"}
                </DialogTitle>
                <DialogDescription>
                  Use até quatro dígitos; deixe o código vazio para geração automática.
                </DialogDescription>
              </DialogHeader>
              {groupForm && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="group-code" label="Código da rota (até 4 dígitos)">
                    <input
                      id="group-code"
                      className={inputCls}
                      value={groupForm.code}
                      onChange={(event) =>
                        setGroupForm({ ...groupForm, code: event.target.value.toUpperCase() })
                      }
                      placeholder="RT-0001"
                      maxLength={7}
                    />
                  </Field>
                  <Field id="group-name" label="Apelido">
                    <input
                      id="group-name"
                      className={inputCls}
                      value={groupForm.name}
                      onChange={(event) => setGroupForm({ ...groupForm, name: event.target.value })}
                    />
                  </Field>
                </div>
              )}
              {error && groupForm && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setGroupForm(null)}>
                  Cancelar
                </Button>
                <Button disabled={busy} onClick={saveGroup}>
                  {busy ? "Salvando…" : "Salvar rota"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={!!subrouteForm} onOpenChange={(open) => !open && setSubrouteForm(null)}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto !border-2 !border-black sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>
                  {subrouteForm?.id ? "Editar sub-rota" : "Cadastrar sub-rota"}
                </DialogTitle>
                <DialogDescription>
                  Selecione dias, unidades em ordem e os horários previstos para cada parada. As
                  posições sem unidade permanecem em branco até você selecioná-las.
                </DialogDescription>
              </DialogHeader>
              {subrouteForm && (
                <div className="space-y-5">
                  <Field id="subroute-name" label="Apelido da sub-rota">
                    <input
                      id="subroute-name"
                      className={inputCls}
                      value={subrouteForm.name}
                      onChange={(event) =>
                        setSubrouteForm({ ...subrouteForm, name: event.target.value })
                      }
                    />
                  </Field>
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">Dias de execução</legend>
                    <div className="flex flex-wrap gap-2">
                      {days.map((day) => (
                        <label
                          key={day.id}
                          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={subrouteForm.weekdays.includes(day.id)}
                            onChange={(event) =>
                              setSubrouteForm({
                                ...subrouteForm,
                                weekdays: event.target.checked
                                  ? [...subrouteForm.weekdays, day.id].sort((a, b) => a - b)
                                  : subrouteForm.weekdays.filter((value) => value !== day.id),
                              })
                            }
                          />
                          {day.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field id="subroute-start" label="Iniciar a partir de">
                      <input
                        id="subroute-start"
                        type="date"
                        className={inputCls}
                        value={subrouteForm.startsOn}
                        onChange={(event) =>
                          setSubrouteForm({ ...subrouteForm, startsOn: event.target.value })
                        }
                      />
                    </Field>
                    <Field id="subroute-end" label="Encerrar em (opcional)">
                      <input
                        id="subroute-end"
                        type="date"
                        min={subrouteForm.startsOn}
                        className={inputCls}
                        value={subrouteForm.endsOn}
                        onChange={(event) =>
                          setSubrouteForm({ ...subrouteForm, endsOn: event.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">Unidades e horários</h3>
                      <p className="text-xs text-muted-foreground">
                        Busque a unidade pelo nome ou endereço e escolha uma sugestão. Primeira:
                        somente saída. Última: somente chegada. Intermediárias: chegada e saída.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSubrouteForm({
                          ...subrouteForm,
                          stops: normalizeStops([...subrouteForm.stops, newStop()]),
                        })
                      }
                    >
                      <Plus className="h-4 w-4" />
                      Adicionar unidade
                    </Button>
                  </div>
                  <div className="space-y-3" aria-label="Organização das unidades e horários">
                    {subrouteForm.stops.map((stop, index) => {
                      const first = index === 0;
                      const last = index === subrouteForm.stops.length - 1;
                      return (
                        <div
                          key={stop.id}
                          className="rounded-xl border-2 border-black bg-card p-4 shadow-sm"
                        >
                          <div className="mb-3 flex items-center justify-between">
                            <p className="text-sm font-semibold">
                              {index + 1}.{" "}
                              {first
                                ? "Ponto de saída"
                                : last
                                  ? "Ponto de chegada"
                                  : "Parada intermediária"}
                            </p>
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                aria-label="Mover unidade para cima"
                                disabled={first}
                                onClick={() => {
                                  const next = [...subrouteForm.stops];
                                  const previous = next[index - 1];
                                  if (!previous) return;
                                  next[index - 1] = stop;
                                  next[index] = previous;
                                  setSubrouteForm({ ...subrouteForm, stops: normalizeStops(next) });
                                }}
                              >
                                <ChevronUp className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                aria-label="Mover unidade para baixo"
                                disabled={last}
                                onClick={() => {
                                  const next = [...subrouteForm.stops];
                                  const following = next[index + 1];
                                  if (!following) return;
                                  next[index + 1] = stop;
                                  next[index] = following;
                                  setSubrouteForm({ ...subrouteForm, stops: normalizeStops(next) });
                                }}
                              >
                                <ChevronDown className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={subrouteForm.stops.length <= 2}
                                onClick={() =>
                                  setSubrouteForm({
                                    ...subrouteForm,
                                    stops: normalizeStops(
                                      subrouteForm.stops.filter((item) => item.id !== stop.id),
                                    ),
                                  })
                                }
                              >
                                Remover
                              </Button>
                            </div>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-[1fr_150px_150px]">
                            <Field id={`stop-unit-${stop.id}`} label="Unidade">
                              <UnitPicker
                                id={`stop-unit-${stop.id}`}
                                key={stop.id}
                                units={units}
                                selectedId={stop.unitId}
                                onSelect={(unitId) =>
                                  setSubrouteForm({
                                    ...subrouteForm,
                                    stops: subrouteForm.stops.map((item) =>
                                      item.id === stop.id ? { ...item, unitId } : item,
                                    ),
                                  })
                                }
                              />
                            </Field>
                            {!first && (
                              <Field id={`stop-arrival-${stop.id}`} label="Chegada">
                                <input
                                  id={`stop-arrival-${stop.id}`}
                                  type="time"
                                  className={stopFieldCls}
                                  value={stop.arrivalTime ?? ""}
                                  onChange={(event) =>
                                    setSubrouteForm({
                                      ...subrouteForm,
                                      stops: subrouteForm.stops.map((item) =>
                                        item.id === stop.id
                                          ? { ...item, arrivalTime: event.target.value || null }
                                          : item,
                                      ),
                                    })
                                  }
                                />
                              </Field>
                            )}
                            {!last && (
                              <Field id={`stop-departure-${stop.id}`} label="Saída">
                                <input
                                  id={`stop-departure-${stop.id}`}
                                  type="time"
                                  className={stopFieldCls}
                                  value={stop.departureTime ?? ""}
                                  onChange={(event) =>
                                    setSubrouteForm({
                                      ...subrouteForm,
                                      stops: subrouteForm.stops.map((item) =>
                                        item.id === stop.id
                                          ? { ...item, departureTime: event.target.value || null }
                                          : item,
                                      ),
                                    })
                                  }
                                />
                              </Field>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={subrouteForm.active}
                      onChange={(event) =>
                        setSubrouteForm({ ...subrouteForm, active: event.target.checked })
                      }
                    />
                    Sub-rota ativa
                  </label>
                </div>
              )}
              {error && subrouteForm && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setSubrouteForm(null)}>
                  Cancelar
                </Button>
                <Button disabled={busy} onClick={saveSubrouteDefinition}>
                  {busy ? "Salvando…" : "Salvar sub-rota"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={!!assignment} onOpenChange={(open) => !open && setAssignment(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {assignment?.kind === "route"
                    ? "Atribuir rota"
                    : "Atribuir somente esta sub-rota"}
                </DialogTitle>
                <DialogDescription>
                  {assignment?.title}
                  {assignment?.kind === "route"
                    ? " · o colaborador será herdado por todas as sub-rotas sem atribuição individual."
                    : " · deixe sem colaborador para remover a exceção e voltar a herdar."}
                </DialogDescription>
              </DialogHeader>
              {assignment && (
                <div className="space-y-4">
                  <Field
                    id="assign-collaborator"
                    label={
                      assignment.kind === "route" ? "Colaborador padrão" : "Colaborador da sub-rota"
                    }
                  >
                    <select
                      id="assign-collaborator"
                      className={inputCls}
                      value={assignment.collaboratorId}
                      onChange={(event) =>
                        setAssignment({ ...assignment, collaboratorId: event.target.value })
                      }
                    >
                      <option value="">
                        {assignment.kind === "route"
                          ? "Sem atribuição padrão"
                          : "Herdar atribuição da rota"}
                      </option>
                      {activePeople.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name} · {person.matricula}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {assignment.kind === "route" && (
                    <Field id="assign-vehicle" label="Veículo (opcional)">
                      <select
                        id="assign-vehicle"
                        className={inputCls}
                        value={assignment.vehicleId ?? ""}
                        onChange={(event) =>
                          setAssignment({ ...assignment, vehicleId: event.target.value })
                        }
                      >
                        <option value="">Sem veículo</option>
                        {availableVehicles.map((vehicle) => (
                          <option key={vehicle.id} value={vehicle.id}>
                            {vehicle.plate} · {vehicle.model}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
              )}
              {error && assignment && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setAssignment(null)}>
                  Cancelar
                </Button>
                <Button disabled={busy} onClick={saveAssignment}>
                  {busy ? "Salvando…" : "Salvar atribuição"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </section>
      ) : (
        <section role="tabpanel" id="route-executions-panel" aria-labelledby="route-executions-tab">
          <RouteExecutionsPanel embedded />
        </section>
      )}
    </>
  );
}
