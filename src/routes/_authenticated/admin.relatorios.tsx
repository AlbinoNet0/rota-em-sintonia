import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Download,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
  ChevronDown,
} from "lucide-react";
import { executionLabel } from "@/lib/route-identifiers";
import { fmtDuration } from "@/lib/store";
import type { Route as RouteData, OpEvent } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { pageHead } from "@/lib/page-head";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { subrouteAdminQueryOptions } from "@/lib/admin-queries";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { EmptyState, RoutePill } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  formatOperationalDateTime,
  formatOperationalDay,
  isDateInPeriod,
  isHistoricalEvent,
  isHistoricalRoute,
  operationalDate,
  previousOperationalDay,
  routeOperationalDay,
} from "@/features/dashboard/operational-day";
import { useOperationalToday } from "@/features/dashboard/use-operational-today";

export const Route = createFileRoute("/_authenticated/admin/relatorios")({
  head: () =>
    pageHead(
      "Relatórios e histórico",
      "Consulta de execuções e ocorrências de dias anteriores, com horários, duração e motivo.",
    ),
  component: Reports,
});

const PAGE_SIZE = 25;
const exportedCsvValue = (value: unknown) => {
  const raw = String(value ?? "");
  // Dados de nomes/observações não podem virar fórmulas ao abrir o CSV.
  const safe = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
};

function exportCsv(filename: string, rows: string[][]) {
  const contents = "\uFEFF" + rows.map((row) => row.map(exportedCsvValue).join(";")).join("\r\n");
  const blob = new Blob([contents], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

type Choice = {
  id: string;
  label: string;
  detail?: string;
  kind?: "colaborador" | "rota" | "unidade" | "ocorrencia" | "grupo" | "subrota";
};
type Period = "ontem" | "7" | "30" | "todos" | "personalizado";
type Status = "todos" | "finalizada" | "incompleta" | "atribuida";
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
const priorDay = (day: string, delta: number) => {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};
const statusName = (status: string) =>
  status === "finalizada"
    ? "Finalizada"
    : status === "incompleta"
      ? "Incompleta"
      : status === "atribuida"
        ? "Não iniciada"
        : status === "em_andamento"
          ? "Em andamento"
          : status;

function SearchChoice({
  id,
  label,
  placeholder,
  choices,
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  choices: Choice[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const selected = choices.find((choice) => choice.id === value);
  const matching = choices
    .filter((choice) =>
      normalize(choice.label + " " + (choice.detail ?? "")).includes(normalize(typed)),
    )
    .slice(0, 8);
  const select = (choice: Choice) => {
    onChange(choice.id);
    setTyped("");
    setOpen(false);
    setHighlighted(0);
  };
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className={inputCls + " !border-2 !border-black dark:!border-white/70 pr-9"}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={id + "-options"}
          aria-activedescendant={
            open && matching[highlighted] ? id + "-option-" + highlighted : undefined
          }
          placeholder={placeholder}
          value={open ? typed : (selected?.label ?? "")}
          onFocus={() => {
            setOpen(true);
            setTyped("");
            setHighlighted(0);
          }}
          onBlur={() => {
            setOpen(false);
            setTyped("");
          }}
          onChange={(event) => {
            setTyped(event.target.value);
            setOpen(true);
            setHighlighted(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setHighlighted((v) => Math.min(v + 1, matching.length - 1));
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlighted((v) => Math.max(0, v - 1));
            }
            if (event.key === "Enter" && open && matching[highlighted]) {
              event.preventDefault();
              select(matching[highlighted]);
            }
          }}
        />
        {value && (
          <button
            type="button"
            aria-label={"Limpar " + label}
            title={"Limpar " + label}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      {open && (
        <ul
          id={id + "-options"}
          role="listbox"
          aria-label={label}
          className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border-2 border-black bg-popover p-1 shadow-lg dark:border-white/70"
        >
          {matching.length ? (
            matching.map((choice, index) => (
              <li
                key={choice.id}
                id={id + "-option-" + index}
                role="option"
                aria-selected={choice.id === value}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(choice)}
                  className={
                    "w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted " +
                    (index === highlighted ? "bg-muted" : "")
                  }
                >
                  <span className="block font-medium">{choice.label}</span>
                  {choice.detail && (
                    <span className="block text-xs text-muted-foreground">{choice.detail}</span>
                  )}
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-sm text-muted-foreground">Nenhuma opção encontrada.</li>
          )}
        </ul>
      )}
    </div>
  );
}

function Reports() {
  const { data: state, loading, error, refresh } = useOperations();
  const { data: structure, isError: structureError } = useQuery(subrouteAdminQueryOptions());
  const today = useOperationalToday();
  const yesterday = previousOperationalDay(today);
  const [period, setPeriod] = useState<Period>("7");
  const [customFrom, setCustomFrom] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [status, setStatus] = useState<Status>("todos");
  const [term, setTerm] = useState("");
  const [quick, setQuick] = useState<Choice | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const [collaboratorId, setCollaboratorId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [subrouteId, setSubrouteId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [executionPage, setExecutionPage] = useState(0);
  const [occurrencePage, setOccurrencePage] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(null);
  const resetPages = () => {
    setExecutionPage(0);
    setOccurrencePage(0);
  };
  const from =
    period === "ontem"
      ? yesterday
      : period === "7"
        ? priorDay(today, -7)
        : period === "30"
          ? priorDay(today, -30)
          : period === "personalizado"
            ? customFrom
            : "";
  const until = period === "personalizado" ? customUntil : period === "todos" ? "" : yesterday;
  const invalid =
    Boolean(from && until && from > until) ||
    Boolean(until && until > yesterday) ||
    Boolean(from && from > yesterday);
  const periodLabel =
    period === "ontem"
      ? "Ontem"
      : period === "7"
        ? "Últimos 7 dias"
        : period === "30"
          ? "Últimos 30 dias"
          : period === "todos"
            ? "Todo o histórico"
            : "Período personalizado";

  const historicRoutes = useMemo(
    () =>
      state.routes.filter(
        (route) =>
          isHistoricalRoute(route, today) &&
          route.status !== "rascunho" &&
          route.status !== "disponivel",
      ),
    [state.routes, today],
  );
  const routeById = useMemo(
    () => new Map(state.routes.map((route) => [route.id, route])),
    [state.routes],
  );
  const collaboratorById = useMemo(
    () => new Map(state.collaborators.map((person) => [person.id, person])),
    [state.collaborators],
  );
  const groupById = useMemo(
    () => new Map((structure?.routeGroups ?? []).map((group) => [group.id, group])),
    [structure],
  );
  const subrouteById = useMemo(
    () => new Map((structure?.subroutes ?? []).map((subroute) => [subroute.id, subroute])),
    [structure],
  );
  const unitById = useMemo(
    () => new Map((structure?.units ?? []).map((unit) => [unit.id, unit])),
    [structure],
  );
  const eventsByRoute = useMemo(() => {
    const grouped = new Map<string, OpEvent[]>();
    for (const event of state.events) {
      if (event.sync !== "confirmado") continue;
      const events = grouped.get(event.routeId) ?? [];
      events.push(event);
      grouped.set(event.routeId, events);
    }
    return grouped;
  }, [state.events]);
  const stopsBySubroute = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const stop of structure?.stops ?? []) {
      if (!stop.unit_id) continue;
      const ids = grouped.get(stop.subroute_id) ?? [];
      ids.push(stop.unit_id);
      grouped.set(stop.subroute_id, ids);
    }
    return grouped;
  }, [structure]);
  const personName = (id?: string) =>
    (id ? collaboratorById.get(id)?.name : undefined) ?? "Não informado";
  const routeEvents = (id: string) => eventsByRoute.get(id) ?? [];
  const countEvents = (id: string, type: string) =>
    routeEvents(id).filter((event) => event.type === type).length;
  const groupName = (route: RouteData) =>
    route.routeGroupId ? (groupById.get(route.routeGroupId)?.name ?? "") : "";
  const subrouteName = (route: RouteData) =>
    route.subrouteId ? (subrouteById.get(route.subrouteId)?.name ?? "") : "";
  const unitNames = (route: RouteData) => {
    const names = route.points.flatMap((point) => [point.name, point.address]);
    if (route.subrouteId)
      for (const id of stopsBySubroute.get(route.subrouteId) ?? []) {
        const unit = unitById.get(id);
        if (unit) names.push(unit.name, unit.address);
      }
    return names;
  };

  const groupChoices: Choice[] = useMemo(() => {
    const ids = new Set(
      historicRoutes.map((route) => route.routeGroupId).filter((id): id is string => Boolean(id)),
    );
    return [...ids]
      .map((id) => {
        const group = groupById.get(id);
        return {
          id,
          label: group
            ? group.code + " · " + group.name
            : "Rota principal histórica · " + id.slice(0, 8),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [historicRoutes, groupById]);
  const subrouteChoices: Choice[] = useMemo(() => {
    const routes = historicRoutes.filter(
      (route) => Boolean(route.subrouteId) && (!groupId || route.routeGroupId === groupId),
    );
    const unique = new Map<string, Choice>();
    for (const route of routes)
      if (route.subrouteId) {
        const def = subrouteById.get(route.subrouteId);
        unique.set(route.subrouteId, {
          id: route.subrouteId,
          label: def
            ? (def.code ?? route.code) + " · " + def.name
            : route.code + " · " + route.name,
        });
      }
    return [...unique.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [historicRoutes, groupId, subrouteById]);
  const unitChoices: Choice[] = useMemo(() => {
    const unique = new Map<string, Choice>();
    const knownNames = new Set<string>();
    for (const unit of structure?.units ?? []) {
      unique.set(unit.id, { id: unit.id, label: unit.name, detail: unit.address });
      knownNames.add(normalize(unit.name));
    }
    for (const route of historicRoutes)
      for (const point of route.points) {
        const name = normalize(point.name);
        if (name && !knownNames.has(name)) {
          knownNames.add(name);
          unique.set("historico:" + name, {
            id: "historico:" + name,
            label: point.name,
            detail: point.address || "Unidade do histórico",
          });
        }
      }
    return [...unique.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [historicRoutes, structure]);

  const unitMatches = (route: RouteData, id: string) => {
    if (!id) return true;
    const selected = unitChoices.find((choice) => choice.id === id);
    if (!selected) return false;
    const name = normalize(selected.label);
    if (route.points.some((point) => normalize(point.name) === name)) return true;
    return Boolean(route.subrouteId && stopsBySubroute.get(route.subrouteId)?.includes(id));
  };
  const routeIdentityText = (route: RouteData) =>
    [
      route.name,
      route.code,
      executionLabel(route),
      groupName(route),
      subrouteName(route),
      personName(route.collaboratorId),
      collaboratorById.get(route.collaboratorId ?? "")?.matricula ?? "",
      ...unitNames(route),
    ].join(" ");
  const routeSearchText = (route: RouteData) =>
    normalize(
      [
        routeIdentityText(route),
        ...routeEvents(route.id).flatMap((event) => [event.category ?? "", event.note ?? ""]),
      ].join(" "),
    );
  const eventSearchText = (event: OpEvent) => {
    const route = routeById.get(event.routeId);
    // Uma ocorrência não deve aparecer só porque OUTRA ocorrência da mesma rota contém a palavra.
    return normalize(
      [
        event.category ?? "",
        event.note ?? "",
        personName(event.collaboratorId),
        collaboratorById.get(event.collaboratorId ?? "")?.matricula ?? "",
        route ? routeIdentityText(route) : "",
      ].join(" "),
    );
  };
  const matchesQuickRoute = (route: RouteData) => {
    if (!quick) return true;
    if (quick.kind === "rota") return route.id === quick.id;
    if (quick.kind === "colaborador") return route.collaboratorId === quick.id;
    if (quick.kind === "grupo") return route.routeGroupId === quick.id;
    if (quick.kind === "subrota") return route.subrouteId === quick.id;
    if (quick.kind === "unidade") return unitMatches(route, quick.id);
    if (quick.kind === "ocorrencia")
      return routeEvents(route.id).some((event) => event.id === quick.id);
    return true;
  };
  const matchesRouteFilters = (route: RouteData) =>
    (!collaboratorId || route.collaboratorId === collaboratorId) &&
    (!groupId || route.routeGroupId === groupId) &&
    (!subrouteId || route.subrouteId === subrouteId) &&
    (!unitId || unitMatches(route, unitId)) &&
    (status === "todos" || route.status === status) &&
    matchesQuickRoute(route);

  const executions = useMemo(
    () =>
      historicRoutes
        .filter(
          (route) =>
            !invalid &&
            isDateInPeriod(routeOperationalDay(route), from, until) &&
            matchesRouteFilters(route) &&
            (!term.trim() || routeSearchText(route).includes(normalize(term))),
        )
        .sort(
          (a, b) =>
            (routeOperationalDay(b) ?? "").localeCompare(routeOperationalDay(a) ?? "") ||
            (b.startedAt ?? b.scheduledAt ?? "").localeCompare(
              a.startedAt ?? a.scheduledAt ?? "",
            ) ||
            a.code.localeCompare(b.code, "pt-BR"),
          // Depends on search/filter selection; helpers read the matching cached snapshots.
        ),
    [
      historicRoutes,
      state.events,
      state.collaborators,
      structure,
      from,
      until,
      status,
      collaboratorId,
      groupId,
      subrouteId,
      unitId,
      quick,
      term,
      invalid,
    ],
  );
  // A ocorrência pertence à sua DATA REAL, nunca à data de sincronização.
  const occurrences = useMemo(
    () =>
      state.events
        .filter((event) => {
          if (
            event.type !== "ocorrencia" ||
            event.sync !== "confirmado" ||
            !isHistoricalEvent(event, today) ||
            invalid ||
            !isDateInPeriod(operationalDate(event.createdAt), from, until)
          )
            return false;
          const route = routeById.get(event.routeId);
          if (!route)
            return (
              !quick &&
              !groupId &&
              !subrouteId &&
              !unitId &&
              !collaboratorId &&
              status === "todos" &&
              (!term.trim() || eventSearchText(event).includes(normalize(term)))
            );
          if (!matchesRouteFilters(route)) return false;
          if (quick?.kind === "ocorrencia" && event.id !== quick.id) return false;
          return !term.trim() || eventSearchText(event).includes(normalize(term));
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.events,
      routeById,
      today,
      from,
      until,
      status,
      collaboratorId,
      groupId,
      subrouteId,
      unitId,
      quick,
      term,
      invalid,
      structure,
    ],
  );
  const collaboratorChoices: Choice[] = state.collaborators.map((person) => ({
    id: person.id,
    label: person.name,
    detail: person.matricula,
  }));
  const suggestions = useMemo(() => {
    // Não percorre o histórico inteiro até existir uma busca com significado.
    const word = normalize(term);
    if (word.length < 2) return [];
    const source: Choice[] = [
      ...collaboratorChoices.map((item) => ({ ...item, kind: "colaborador" as const })),
      ...groupChoices.map((item) => ({
        ...item,
        kind: "grupo" as const,
        detail: "Rota principal",
      })),
      ...subrouteChoices.map((item) => ({ ...item, kind: "subrota" as const, detail: "Sub-rota" })),
      ...unitChoices.map((item) => ({
        ...item,
        kind: "unidade" as const,
        detail: "Unidade · " + (item.detail ?? ""),
      })),
      ...historicRoutes.map((route) => ({
        id: route.id,
        label: route.code + " · " + route.name,
        detail: "Execução " + formatOperationalDay(routeOperationalDay(route)),
        kind: "rota" as const,
      })),
      ...state.events
        .filter((event) => event.type === "ocorrencia" && isHistoricalEvent(event, today))
        .map((event) => ({
          id: event.id,
          label: (event.category ?? "Ocorrência") + " · " + (event.note ?? "").slice(0, 90),
          detail: formatOperationalDateTime(event.createdAt),
          kind: "ocorrencia" as const,
        })),
    ];
    return source
      .filter((item) => normalize(item.label + " " + (item.detail ?? "")).includes(word))
      .slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    term,
    historicRoutes,
    state.events,
    state.collaborators,
    unitChoices,
    groupChoices,
    subrouteChoices,
    today,
  ]);
  const chooseSuggestion = (item: Choice) => {
    setQuick(item);
    setTerm("");
    setShowSuggestions(false);
    setSuggestionIndex(0);
    resetPages();
  };
  const chips = [
    quick && {
      label: quick.label,
      remove: () => {
        setQuick(null);
        resetPages();
      },
    },
    status !== "todos" && {
      label: "Situação: " + statusName(status),
      remove: () => {
        setStatus("todos");
        resetPages();
      },
    },
    collaboratorId && {
      label: "Colaborador: " + personName(collaboratorId),
      remove: () => {
        setCollaboratorId("");
        resetPages();
      },
    },
    groupId && {
      label: "Rota principal: " + (groupChoices.find((item) => item.id === groupId)?.label ?? ""),
      remove: () => {
        setGroupId("");
        setSubrouteId("");
        resetPages();
      },
    },
    subrouteId && {
      label: "Sub-rota: " + (subrouteChoices.find((item) => item.id === subrouteId)?.label ?? ""),
      remove: () => {
        setSubrouteId("");
        resetPages();
      },
    },
    unitId && {
      label: "Unidade: " + (unitChoices.find((item) => item.id === unitId)?.label ?? ""),
      remove: () => {
        setUnitId("");
        resetPages();
      },
    },
  ].filter((chip): chip is { label: string; remove: () => void } => Boolean(chip));
  const periodDescription = from
    ? formatOperationalDay(from) + " a " + (until ? formatOperationalDay(until) : "ontem")
    : "Início dos registros até " +
      (until ? formatOperationalDay(until) : formatOperationalDay(yesterday));
  const reportFilters = [
    periodLabel,
    ...chips.map((chip) => chip.label),
    term.trim() ? 'Busca: "' + term.trim() + '"' : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const completed = executions.filter((route) => route.status === "finalizada").length;
  const incomplete = executions.filter((route) => route.status === "incompleta").length;
  const notStarted = executions.filter((route) => route.status === "atribuida").length;
  const executionPages = Math.ceil(executions.length / PAGE_SIZE);
  const occurrencePages = Math.ceil(occurrences.length / PAGE_SIZE);
  const shownExecutions = executions.slice(
    executionPage * PAGE_SIZE,
    (executionPage + 1) * PAGE_SIZE,
  );
  const shownOccurrences = occurrences.slice(
    occurrencePage * PAGE_SIZE,
    (occurrencePage + 1) * PAGE_SIZE,
  );
  const selectedRoute = detailId ? routeById.get(detailId) : undefined;
  const selectedEvents = selectedRoute
    ? routeEvents(selectedRoute.id)
        .slice()
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    : [];

  const clear = () => {
    setPeriod("7");
    setCustomFrom("");
    setCustomUntil("");
    setStatus("todos");
    setTerm("");
    setQuick(null);
    setGroupId("");
    setSubrouteId("");
    setUnitId("");
    setCollaboratorId("");
    resetPages();
  };
  const exportExecutions = () =>
    exportCsv("relatorio-execucoes.csv", [
      ["Período", periodDescription],
      ["Filtros", reportFilters],
      [],
      [
        "Data operacional",
        "Rota",
        "Colaborador",
        "Situação",
        "Início",
        "Finalização",
        "Duração",
        "Chegadas",
        "Saídas",
        "Marcadores",
        "Ocorrências",
      ],
      ...executions.map((route) => [
        formatOperationalDay(routeOperationalDay(route)),
        executionLabel(route) + " · " + route.name,
        personName(route.collaboratorId),
        statusName(route.status),
        formatOperationalDateTime(route.startedAt),
        formatOperationalDateTime(route.finishedAt),
        route.startedAt && route.finishedAt ? fmtDuration(route.startedAt, route.finishedAt) : "—",
        String(countEvents(route.id, "chegada_unidade")),
        String(countEvents(route.id, "saida_unidade")),
        String(countEvents(route.id, "marcador")),
        String(countEvents(route.id, "ocorrencia")),
      ]),
    ]);
  const exportOccurrences = () =>
    exportCsv("relatorio-ocorrencias.csv", [
      ["Período", periodDescription],
      ["Filtros", reportFilters],
      [],
      ["Data e horário", "Rota", "Colaborador", "Categoria", "Descrição", "ID do evento"],
      ...occurrences.map((event) => {
        const route = routeById.get(event.routeId);
        return [
          formatOperationalDateTime(event.createdAt),
          route ? executionLabel(route) + " · " + route.name : event.routeId,
          personName(event.collaboratorId),
          event.category ?? "Ocorrência",
          event.note ?? "",
          event.id,
        ];
      }),
    ]);

  const executionTable = (items: typeof executions, print = false) => (
    <div
      className={
        print ? "" : "overflow-x-auto rounded-lg border-2 border-black dark:border-white/70"
      }
    >
      <table className="w-full min-w-[880px] text-left text-sm">
        <thead>
          <tr className="border-b-2 border-black bg-muted/50 text-foreground dark:border-white/70">
            {[
              "Data",
              "Rota / colaborador",
              "Situação",
              "Início",
              "Fim",
              "Duração",
              "Ocorrências",
            ].map((heading) => (
              <th scope="col" key={heading} className="px-2 py-3 font-semibold">
                {heading}
              </th>
            ))}
            {!print && (
              <th scope="col" className="px-2 py-3 font-semibold">
                Detalhes
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((route) => (
            <tr
              key={route.id}
              className="border-b-2 border-black/50 last:border-b-0 hover:bg-muted/30 dark:border-white/50"
            >
              <td className="whitespace-nowrap px-2 py-3">
                {formatOperationalDay(routeOperationalDay(route))}
              </td>
              <td className="px-2 py-3">
                <span className="font-semibold">
                  {executionLabel(route)} · {route.name}
                </span>
                <p className="text-xs text-muted-foreground">
                  {personName(route.collaboratorId)} · {countEvents(route.id, "chegada_unidade")}{" "}
                  chegadas · {countEvents(route.id, "saida_unidade")} saídas
                </p>
              </td>
              <td className="px-2 py-3">
                {route.status === "atribuida" ? (
                  "Não iniciada"
                ) : print ? (
                  statusName(route.status)
                ) : (
                  <RoutePill s={route.status} />
                )}
              </td>
              <td className="whitespace-nowrap px-2 py-3">
                {formatOperationalDateTime(route.startedAt)}
              </td>
              <td className="whitespace-nowrap px-2 py-3">
                {formatOperationalDateTime(route.finishedAt)}
              </td>
              <td className="whitespace-nowrap px-2 py-3">
                {route.startedAt && route.finishedAt
                  ? fmtDuration(route.startedAt, route.finishedAt)
                  : "—"}
              </td>
              <td className="px-2 py-3 tabular-nums">{countEvents(route.id, "ocorrencia")}</td>
              {!print && (
                <td className="px-2 py-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-2 border-black dark:border-white/70"
                    onClick={() => setDetailId(route.id)}
                  >
                    Ver detalhes
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const occurrencesList = (items: typeof occurrences) => (
    <div className="divide-y-2 divide-black/70 rounded-lg border-2 border-black bg-card px-4 dark:divide-white/50 dark:border-white/70">
      {items.map((event) => {
        const route = routeById.get(event.routeId);
        return (
          <article key={event.id} className="grid gap-2 py-4 md:grid-cols-[160px_1fr]">
            <time className="text-sm font-semibold tabular-nums" dateTime={event.createdAt}>
              {formatOperationalDateTime(event.createdAt)}
            </time>
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{event.category ?? "Ocorrência"}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                {event.note || "Sem descrição."}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {route ? executionLabel(route) + " · " + route.name : "Execução " + event.routeId}
                {" · "}
                {personName(event.collaboratorId)}
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );

  const pagination = (page: number, count: number, setPage: (page: number) => void) =>
    count > 1 && (
      <nav
        aria-label="Páginas de resultados"
        className="mt-3 flex flex-wrap items-center justify-end gap-3"
      >
        <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
          Anterior
        </Button>
        <span className="text-sm">
          Página {page + 1} de {count}
        </span>
        <Button variant="outline" disabled={page + 1 >= count} onClick={() => setPage(page + 1)}>
          Próxima
        </Button>
      </nav>
    );

  return (
    <div className="execution-report min-w-0">
      <div className="print-hidden">
        <div className="mb-6 border-b-2 border-black pb-4 dark:border-white/70">
          <PageHeader
            title="Relatórios e histórico"
            subtitle="Encontre os registros, confira os resultados e exporte seu relatório."
          />
        </div>
        <section
          aria-label="Pesquisar histórico"
          className="mb-5 space-y-5 rounded-xl border-2 border-black bg-card p-4 shadow-sm dark:border-white/70 md:p-5"
        >
          <div className="border-b-2 border-black pb-4 dark:border-white/70">
            <h2 className="text-lg font-bold">1. Localizar informações</h2>
            <p className="text-sm text-muted-foreground">
              Pesquise por nome, matrícula ou rota. Ajuste o período e a situação apenas se
              precisar.
            </p>
          </div>
          <div>
            <label htmlFor="report-search" className="mb-2 block text-sm font-semibold">
              Buscar no histórico
            </label>
            <div className="relative">
              <Search aria-hidden className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
              <input
                id="report-search"
                className={
                  inputCls + " !border-2 !border-black dark:!border-white/70 !py-3 pl-10 pr-10"
                }
                role="combobox"
                autoComplete="off"
                aria-autocomplete="list"
                aria-expanded={showSuggestions && suggestions.length > 0}
                aria-controls="report-search-options"
                aria-activedescendant={
                  showSuggestions && suggestions[suggestionIndex]
                    ? "report-search-option-" + suggestionIndex
                    : undefined
                }
                placeholder="Nome, matrícula, rota, sub-rota, unidade ou ocorrência"
                value={term}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setShowSuggestions(false)}
                onChange={(event) => {
                  setTerm(event.target.value);
                  setQuick(null);
                  setShowSuggestions(true);
                  setSuggestionIndex(0);
                  resetPages();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setShowSuggestions(false);
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setSuggestionIndex((v) => Math.min(v + 1, suggestions.length - 1));
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setSuggestionIndex((v) => Math.max(0, v - 1));
                  }
                  if (event.key === "Enter" && showSuggestions && suggestions[suggestionIndex]) {
                    event.preventDefault();
                    chooseSuggestion(suggestions[suggestionIndex]);
                  }
                }}
              />
              {term && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setTerm("");
                    resetPages();
                  }}
                  className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              {showSuggestions && term.trim().length >= 2 && (
                <ul
                  id="report-search-options"
                  role="listbox"
                  aria-label="Sugestões de pesquisa"
                  className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-lg border-2 border-black bg-popover p-1 shadow-lg dark:border-white/70"
                >
                  {suggestions.length ? (
                    suggestions.map((item, index) => (
                      <li
                        role="option"
                        aria-selected={index === suggestionIndex}
                        id={"report-search-option-" + index}
                        key={item.kind + ":" + item.id}
                      >
                        <button
                          type="button"
                          tabIndex={-1}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => chooseSuggestion(item)}
                          className={
                            "w-full rounded-md px-3 py-2 text-left hover:bg-muted " +
                            (index === suggestionIndex ? "bg-muted" : "")
                          }
                        >
                          <span className="block text-sm font-semibold">{item.label}</span>
                          <span className="text-xs text-muted-foreground">
                            {item.kind === "colaborador"
                              ? "Colaborador · "
                              : item.kind === "rota"
                                ? "Rota · "
                                : item.kind === "unidade"
                                  ? "Unidade · "
                                  : item.kind === "grupo"
                                    ? "Rota principal · "
                                    : item.kind === "subrota"
                                      ? "Sub-rota · "
                                      : "Ocorrência · "}
                            {item.detail}
                          </span>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="p-3 text-sm text-muted-foreground">
                      Nenhuma sugestão. Você ainda pode pesquisar pelo texto digitado.
                    </li>
                  )}
                </ul>
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Digite pelo menos duas letras ou números. A busca aceita nomes, códigos, matrículas e
              palavras de ocorrências.
            </p>
          </div>
          <div className="space-y-2 border-t-2 border-black pt-4 dark:border-white/70">
            <p className="text-sm font-semibold">Escolha o período</p>
            <div role="group" aria-label="Período do relatório" className="flex flex-wrap gap-2">
              {(
                [
                  ["ontem", "Ontem"],
                  ["7", "7 dias"],
                  ["30", "30 dias"],
                  ["todos", "Todo o histórico"],
                  ["personalizado", "Personalizado"],
                ] as const
              ).map(([id, name]) => (
                <Button
                  type="button"
                  key={id}
                  size="sm"
                  variant={period === id ? "default" : "outline"}
                  aria-pressed={period === id}
                  onClick={() => {
                    setPeriod(id);
                    resetPages();
                  }}
                >
                  {name}
                </Button>
              ))}
            </div>
            {period === "personalizado" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Data inicial" id="report-from">
                  <input
                    id="report-from"
                    type="date"
                    className={inputCls + " !border-2 !border-black dark:!border-white/70"}
                    max={yesterday}
                    value={customFrom}
                    onChange={(event) => {
                      setCustomFrom(event.target.value);
                      resetPages();
                    }}
                  />
                </Field>
                <Field label="Data final" id="report-until">
                  <input
                    id="report-until"
                    type="date"
                    className={inputCls + " !border-2 !border-black dark:!border-white/70"}
                    max={yesterday}
                    min={customFrom || undefined}
                    value={customUntil}
                    onChange={(event) => {
                      setCustomUntil(event.target.value);
                      resetPages();
                    }}
                  />
                </Field>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3 border-t-2 border-black pt-4 dark:border-white/70">
            <Field id="report-status" label="Situação da execução">
              <select
                id="report-status"
                className={
                  inputCls + " min-w-[210px] !border-2 !border-black dark:!border-white/70"
                }
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as Status);
                  resetPages();
                }}
              >
                <option value="todos">Todas as situações</option>
                <option value="finalizada">Finalizadas</option>
                <option value="incompleta">Incompletas</option>
                <option value="atribuida">Não iniciadas</option>
              </select>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="border-2 border-black dark:border-white/70"
                onClick={() => setAdvanced(!advanced)}
                aria-expanded={advanced}
              >
                <SlidersHorizontal className="h-4 w-4" /> Mais filtros{" "}
                <ChevronDown className="h-4 w-4" />
              </Button>
              <Button variant="ghost" onClick={clear}>
                <RotateCcw className="h-4 w-4" /> Limpar filtros
              </Button>
            </div>
          </div>
          {advanced && (
            <div className="grid gap-4 border-t-2 border-black pt-4 dark:border-white/70 md:grid-cols-2 xl:grid-cols-4">
              <SearchChoice
                id="report-collaborator"
                label="Colaborador"
                placeholder="Buscar nome ou matrícula"
                choices={collaboratorChoices}
                value={collaboratorId}
                onChange={(id) => {
                  setCollaboratorId(id);
                  resetPages();
                }}
              />
              <SearchChoice
                id="report-group"
                label="Rota principal"
                placeholder="Buscar rota principal"
                choices={groupChoices}
                value={groupId}
                onChange={(id) => {
                  setGroupId(id);
                  setSubrouteId("");
                  resetPages();
                }}
              />
              <SearchChoice
                id="report-subroute"
                label="Sub-rota"
                placeholder="Buscar sub-rota"
                choices={subrouteChoices}
                value={subrouteId}
                onChange={(id) => {
                  setSubrouteId(id);
                  resetPages();
                }}
              />
              <SearchChoice
                id="report-unit"
                label="Unidade"
                placeholder="Buscar unidade"
                choices={unitChoices}
                value={unitId}
                onChange={(id) => {
                  setUnitId(id);
                  resetPages();
                }}
              />
            </div>
          )}
          {chips.length > 0 && (
            <div
              aria-label="Filtros selecionados"
              className="flex flex-wrap gap-2 border-t-2 border-black pt-4 dark:border-white/70"
            >
              {chips.map((chip, index) => (
                <button
                  type="button"
                  key={index}
                  onClick={chip.remove}
                  title={"Remover " + chip.label}
                  className="inline-flex max-w-full items-center gap-2 rounded-full border-2 border-black bg-muted px-3 py-1 text-xs font-medium dark:border-white/70"
                >
                  <span className="truncate">{chip.label}</span>
                  <X className="h-3 w-3 shrink-0" aria-hidden />
                </button>
              ))}
            </div>
          )}
          <p
            role="status"
            className="rounded-lg border-2 border-black bg-muted/30 px-4 py-3 text-sm font-medium dark:border-white/70"
          >
            Período: {periodDescription} · {executions.length} execuções e {occurrences.length}{" "}
            ocorrências encontradas.
          </p>
        </section>
        {invalid && (
          <p role="alert" className="mb-4 text-sm font-medium text-danger">
            Revise o período: a data final deve ser igual ou posterior à inicial, e ambas devem ser
            anteriores a hoje.
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 text-sm text-danger">
            {error}{" "}
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              Tentar novamente
            </Button>
          </p>
        )}
        {structureError && (
          <p role="status" className="mb-4 text-sm text-warning">
            Não foi possível carregar parte dos cadastros de unidades e sub-rotas. A busca nos
            registros históricos continua disponível.
          </p>
        )}
        <p className="mb-4 text-sm text-muted-foreground">
          Os dados do dia atual permanecem na{" "}
          <Link to="/admin" className="font-semibold text-primary hover:underline">
            Visão geral
          </Link>
          . Horários e ocorrências usam o fuso de São Luís.
        </p>

        <div className="mb-3">
          <h2 className="text-lg font-bold">2. Conferir resultados</h2>
          <p className="text-sm text-muted-foreground">
            Os indicadores e tabelas acompanham automaticamente sua pesquisa.
          </p>
        </div>
        <section
          aria-label="Resumo do período"
          className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          {[
            { label: "Execuções", value: executions.length },
            { label: "Finalizadas", value: completed },
            { label: "Incompletas", value: incomplete },
            { label: "Não iniciadas", value: notStarted },
            { label: "Ocorrências", value: occurrences.length },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border-2 border-black bg-card p-4 shadow-sm dark:border-white/70"
            >
              <p className="font-display text-3xl font-bold tabular-nums">{item.value}</p>
              <p className="text-sm text-muted-foreground">{item.label}</p>
            </div>
          ))}
        </section>

        <section
          aria-label="Gerar relatório"
          className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-black bg-card p-4 shadow-sm dark:border-white/70"
        >
          <div>
            <h2 className="text-lg font-bold">3. Gerar relatório</h2>
            <p className="text-sm text-muted-foreground">
              Os arquivos incluem todos os resultados dos filtros, mesmo quando há várias páginas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => window.print()}
              disabled={
                loading || Boolean(error) || invalid || (!executions.length && !occurrences.length)
              }
            >
              <Printer className="h-4 w-4" /> Salvar PDF / imprimir
            </Button>
            <Button
              variant="outline"
              className="border-2 border-black dark:border-white/70"
              onClick={exportExecutions}
              disabled={loading || Boolean(error) || invalid || !executions.length}
            >
              <Download className="h-4 w-4" /> CSV de execuções
            </Button>
            <Button
              variant="outline"
              className="border-2 border-black dark:border-white/70"
              onClick={exportOccurrences}
              disabled={loading || Boolean(error) || invalid || !occurrences.length}
            >
              <Download className="h-4 w-4" /> CSV de ocorrências
            </Button>
          </div>
        </section>

        <section
          aria-labelledby="historico-execucoes"
          className="mb-5 space-y-4 rounded-xl border-2 border-black bg-card p-4 dark:border-white/70 md:p-5"
        >
          <h2 id="historico-execucoes" className="text-xl font-bold">
            Histórico de execuções ({executions.length})
          </h2>
          {loading ? (
            <p role="status">Carregando execuções…</p>
          ) : executions.length === 0 ? (
            <EmptyState
              title="Nenhuma execução encontrada"
              text="Altere o período, remova algum filtro ou limpe a pesquisa para consultar outros resultados."
            />
          ) : (
            executionTable(shownExecutions)
          )}
          {pagination(executionPage, executionPages, setExecutionPage)}
        </section>
        <section
          aria-labelledby="historico-ocorrencias"
          className="mb-8 space-y-4 rounded-xl border-2 border-black bg-card p-4 dark:border-white/70 md:p-5"
        >
          <h2 id="historico-ocorrencias" className="text-xl font-bold">
            Ocorrências registradas ({occurrences.length})
          </h2>
          {loading ? (
            <p role="status">Carregando ocorrências…</p>
          ) : occurrences.length === 0 ? (
            <EmptyState
              title="Nenhuma ocorrência encontrada"
              text="Este filtro não retornou ocorrências registradas."
            />
          ) : (
            occurrencesList(shownOccurrences)
          )}
          {pagination(occurrencePage, occurrencePages, setOccurrencePage)}
        </section>
        <p className="mt-6 text-xs text-muted-foreground">
          Referência de data: America/Fortaleza (São Luís). A data real de ocorrência prevalece
          sobre a sincronização. A duração só é calculada quando existem início e fim registrados.
        </p>
        <Sheet open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
          <SheetContent
            side="right"
            className="w-full overflow-y-auto border-l-2 border-black dark:border-white/70 sm:max-w-xl"
          >
            <SheetHeader>
              <SheetTitle>Detalhes da execução</SheetTitle>
              <SheetDescription>
                Consulte a rota sem perder a pesquisa e os filtros.
              </SheetDescription>
            </SheetHeader>
            {selectedRoute && (
              <div className="space-y-5 px-4 pb-8">
                <div>
                  <h3 className="text-lg font-bold">
                    {executionLabel(selectedRoute)} · {selectedRoute.name}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {formatOperationalDay(routeOperationalDay(selectedRoute))} ·{" "}
                    {personName(selectedRoute.collaboratorId)}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border-2 border-black p-4 text-sm dark:border-white/70">
                  <div>
                    <dt className="text-muted-foreground">Situação</dt>
                    <dd className="font-semibold">{statusName(selectedRoute.status)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Duração</dt>
                    <dd className="font-semibold">
                      {selectedRoute.startedAt && selectedRoute.finishedAt
                        ? fmtDuration(selectedRoute.startedAt, selectedRoute.finishedAt)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Início</dt>
                    <dd>{formatOperationalDateTime(selectedRoute.startedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Finalização</dt>
                    <dd>{formatOperationalDateTime(selectedRoute.finishedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Chegadas</dt>
                    <dd>{countEvents(selectedRoute.id, "chegada_unidade")}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Saídas</dt>
                    <dd>{countEvents(selectedRoute.id, "saida_unidade")}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Marcadores</dt>
                    <dd>{countEvents(selectedRoute.id, "marcador")}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Ocorrências</dt>
                    <dd>{countEvents(selectedRoute.id, "ocorrencia")}</dd>
                  </div>
                </dl>
                <section>
                  <h4 className="mb-2 font-semibold">Unidades e pontos da rota</h4>
                  {selectedRoute.points.length ? (
                    <ol className="space-y-2">
                      {selectedRoute.points.map((point, index) => (
                        <li
                          key={point.id}
                          className="rounded-lg border-2 border-black p-3 text-sm dark:border-white/70"
                        >
                          <span className="font-semibold">
                            {index + 1}. {point.name}
                          </span>
                          <p className="text-muted-foreground">{point.address}</p>
                          {selectedEvents
                            .filter(
                              (event) =>
                                event.pointId === point.id &&
                                (event.type === "chegada_unidade" ||
                                  event.type === "saida_unidade"),
                            )
                            .map((event) => (
                              <p key={event.id} className="mt-1 text-xs">
                                {event.type === "chegada_unidade" ? "Chegada" : "Saída"}:{" "}
                                {formatOperationalDateTime(event.createdAt)}
                              </p>
                            ))}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Nenhum ponto foi registrado nesta versão da rota.
                    </p>
                  )}
                </section>
                <section>
                  <h4 className="mb-2 font-semibold">Histórico de eventos</h4>
                  {selectedEvents.length ? (
                    <ol className="space-y-3">
                      {selectedEvents.map((event) => (
                        <li
                          key={event.id}
                          className="border-b-2 border-black/60 pb-3 text-sm dark:border-white/50"
                        >
                          <p className="font-semibold">
                            {event.type === "chegada_unidade"
                              ? "Chegada à unidade"
                              : event.type === "saida_unidade"
                                ? "Saída da unidade"
                                : event.type === "marcador"
                                  ? "Marcador"
                                  : event.type === "ocorrencia"
                                    ? (event.category ?? "Ocorrência")
                                    : event.type}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatOperationalDateTime(event.createdAt)}
                          </p>
                          {event.pointId && (
                            <p className="text-xs">
                              {selectedRoute.points.find((point) => point.id === event.pointId)
                                ?.name ?? "Ponto não identificado"}
                            </p>
                          )}
                          {event.note && (
                            <p className="mt-1 whitespace-pre-wrap break-words">{event.note}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Nenhum evento confirmado foi registrado para esta execução.
                    </p>
                  )}
                </section>
                <Button asChild variant="outline">
                  <Link to="/admin/rotas/$id" params={{ id: selectedRoute.id }}>
                    Abrir acompanhamento completo
                  </Link>
                </Button>
              </div>
            )}
          </SheetContent>
        </Sheet>
      </div>

      <div className="print-only">
        <div className="mb-5 border-b pb-4">
          <p className="text-sm font-semibold">Rota em Sintonia</p>
          <h1 className="text-2xl font-bold">Relatório de execuções e ocorrências</h1>
          <p>Período: {periodDescription} · Fuso: São Luís (America/Fortaleza)</p>
          <p className="text-sm">Filtros: {reportFilters}</p>
        </div>
        <p className="mb-5 text-sm">
          Execuções: {executions.length} · Finalizadas: {completed} · Incompletas: {incomplete} ·
          Não iniciadas: {notStarted} · Ocorrências: {occurrences.length}
        </p>
        <h2 className="mb-3 text-xl font-bold">Histórico de execuções ({executions.length})</h2>
        {executions.length ? (
          executionTable(executions, true)
        ) : (
          <p>Nenhuma execução neste período.</p>
        )}
        <h2 className="mb-3 mt-8 text-xl font-bold">
          Ocorrências registradas ({occurrences.length})
        </h2>
        {occurrences.length ? (
          occurrencesList(occurrences)
        ) : (
          <p>Nenhuma ocorrência neste período.</p>
        )}
      </div>
    </div>
  );
}
