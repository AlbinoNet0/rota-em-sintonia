import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Download, Printer, RotateCcw } from "lucide-react";
import { executionLabel } from "@/lib/route-identifiers";
import { fmtDuration } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { pageHead } from "@/lib/page-head";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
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

function Reports() {
  const { data: state, loading, error, refresh } = useOperations();
  const today = useOperationalToday();
  const latestHistoricalDay = previousOperationalDay(today);
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [routeId, setRouteId] = useState("");
  const [collaboratorId, setCollaboratorId] = useState("");
  const [executionPage, setExecutionPage] = useState(0);
  const [occurrencePage, setOccurrencePage] = useState(0);
  const invalid = Boolean(from && until && from > until);

  const historicRoutes = state.routes.filter((route) => isHistoricalRoute(route, today) &&
    route.status !== "rascunho" && route.status !== "disponivel");
  const routeById = new Map(state.routes.map((route) => [route.id, route]));
  const collaboratorById = new Map(state.collaborators.map((person) => [person.id, person.name]));
  const collaboratorName = (id?: string) => (id ? collaboratorById.get(id) : undefined) ?? "Não informado";
  const inSelection = (day: string | null, eventRouteId: string, eventCollaboratorId?: string) =>
    !invalid && isDateInPeriod(day, from, until) &&
    (!routeId || routeId === eventRouteId) &&
    (!collaboratorId || collaboratorId === eventCollaboratorId);

  const executions = historicRoutes
    .filter((route) => inSelection(routeOperationalDay(route), route.id, route.collaboratorId))
    .sort((a, b) =>
      (routeOperationalDay(b) ?? "").localeCompare(routeOperationalDay(a) ?? "") ||
      (b.startedAt ?? b.scheduledAt ?? "").localeCompare(a.startedAt ?? a.scheduledAt ?? "") ||
      a.code.localeCompare(b.code, "pt-BR"),
    );

  // Toda ocorrência é localizada pela data real do evento, nunca pelo momento da sincronização.
  const occurrences = state.events
    .filter((event) => event.type === "ocorrencia" && event.sync === "confirmado" &&
      isHistoricalEvent(event, today) &&
      inSelection(operationalDate(event.createdAt), event.routeId, event.collaboratorId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const eventsByRoute = new Map<string, typeof state.events>();
  for (const event of state.events) {
    if (event.sync !== "confirmado") continue;
    const group = eventsByRoute.get(event.routeId) ?? [];
    group.push(event);
    eventsByRoute.set(event.routeId, group);
  }
  const countEvents = (id: string, type: string) =>
    eventsByRoute.get(id)?.filter((event) => event.type === type).length ?? 0;

  const completed = executions.filter((route) => route.status === "finalizada");
  const cancelled = executions.filter((route) => route.status === "incompleta");
  const notStarted = executions.filter((route) => route.status === "atribuida");
  const executionPageCount = Math.ceil(executions.length / PAGE_SIZE);
  const occurrencePageCount = Math.ceil(occurrences.length / PAGE_SIZE);
  const shownExecutions = executions.slice(executionPage * PAGE_SIZE, (executionPage + 1) * PAGE_SIZE);
  const shownOccurrences = occurrences.slice(occurrencePage * PAGE_SIZE, (occurrencePage + 1) * PAGE_SIZE);

  const resetPage = () => { setExecutionPage(0); setOccurrencePage(0); };
  const exportExecutions = () =>
    exportCsv("historico-execucoes.csv", [
      ["Data operacional", "Rota", "Colaborador", "Situação", "Início", "Finalização", "Duração", "Chegadas", "Saídas", "Marcadores", "Ocorrências"],
      ...executions.map((route) => [
        formatOperationalDay(routeOperationalDay(route)),
        executionLabel(route) + " · " + route.name,
        collaboratorName(route.collaboratorId),
        route.status === "atribuida" ? "Não executada" : route.status,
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
    exportCsv("historico-ocorrencias.csv", [
      ["Data e horário", "Rota", "Colaborador", "Categoria", "Descrição", "ID do evento"],
      ...occurrences.map((event) => {
        const route = routeById.get(event.routeId);
        return [
          formatOperationalDateTime(event.createdAt),
          route ? executionLabel(route) + " · " + route.name : event.routeId,
          collaboratorName(event.collaboratorId),
          event.category ?? "Ocorrência",
          event.note ?? "",
          event.id,
        ];
      }),
    ]);

  return (
    <div className="execution-report">
      <div className="print-only mb-5 border-b pb-4">
        <p className="text-sm font-semibold text-primary">Rota em Sintonia</p>
        <h1 className="mt-2 text-2xl font-bold">Relatórios e histórico</h1>
        <p className="mt-2 text-sm">Período: {from || "Início dos registros"} a {until || "Ontem"} · Dados anteriores a {formatOperationalDay(today)}</p>
      </div>
      <div className="print-hidden">
        <PageHeader
          title="Relatórios e histórico"
          subtitle="Execuções e ocorrências de dias anteriores; o dia corrente é acompanhado na Visão geral."
          actions={
            <Button variant="outline" onClick={() => window.print()} disabled={loading || invalid || (!executions.length && !occurrences.length)}>
              <Printer /> Imprimir / Salvar PDF
            </Button>
          }
        />
      </div>

      <div className="print-hidden mb-6 grid items-end gap-4 border-y py-5 sm:grid-cols-2 xl:grid-cols-5">
        <Field label="Início do período" id="report-from">
          <input type="date" id="report-from" className={inputCls} max={latestHistoricalDay} value={from}
            onChange={(e) => { setFrom(e.target.value); resetPage(); }} />
        </Field>
        <Field label="Fim do período" id="report-until">
          <input type="date" id="report-until" className={inputCls} max={latestHistoricalDay} value={until}
            onChange={(e) => { setUntil(e.target.value); resetPage(); }} />
        </Field>
        <Field label="Rota" id="report-route">
          <select id="report-route" className={inputCls} value={routeId}
            onChange={(e) => { setRouteId(e.target.value); resetPage(); }}>
            <option value="">Todas as rotas</option>
            {historicRoutes.map((route) => (
              <option key={route.id} value={route.id}>
                {executionLabel(route)} · {route.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Colaborador" id="report-collab">
          <select id="report-collab" className={inputCls} value={collaboratorId}
            onChange={(e) => { setCollaboratorId(e.target.value); resetPage(); }}>
            <option value="">Todos os colaboradores</option>
            {state.collaborators.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </Field>
        <Button variant="ghost" onClick={() => {
          setFrom(""); setUntil(""); setRouteId(""); setCollaboratorId(""); resetPage();
          void refresh();
        }}><RotateCcw /> Limpar filtros</Button>
      </div>
      {invalid && <p role="alert" className="mb-4 text-sm text-danger">O fim do período deve ser igual ou posterior ao início.</p>}
      {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
      <p className="mb-5 text-sm text-muted-foreground">
        Apenas dias encerrados aparecem aqui. Ocorrências de hoje continuam na
        <Link to="/admin" className="ml-1 font-semibold text-primary hover:underline">Visão geral</Link> até a virada do dia.
      </p>

      <section aria-labelledby="historico-execucoes" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="historico-execucoes" className="text-xl font-bold">Histórico de execuções</h2>
          <Button variant="outline" onClick={exportExecutions} disabled={!executions.length || invalid}>
            <Download /> Exportar execuções CSV
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-4 border-y py-4">
          {[
            { label: "Execuções no período", value: executions.length },
            { label: "Finalizadas", value: completed.length },
            { label: "Canceladas/incompletas", value: cancelled.length },
            { label: "Não iniciadas", value: notStarted.length },
            { label: "Ocorrências", value: occurrences.length },
          ].map((item) => (
            <div key={item.label}>
              <p className="font-display text-3xl font-bold tabular-nums">{item.value}</p>
              <p className="text-sm text-muted-foreground">{item.label}</p>
            </div>
          ))}
        </div>
        {loading ? <p className="text-sm text-muted-foreground">Carregando histórico…</p> :
        !executions.length ? (
          <EmptyState title="Nenhuma execução de dias anteriores" text="Os dados de hoje passam para o histórico após a virada do dia. Altere o período para consultar outras datas." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  {["Data", "Rota / colaborador", "Situação", "Início", "Fim", "Duração", "Ocorrências"].map((heading) => (
                    <th key={heading} className="px-2 py-3 font-semibold">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownExecutions.map((route) => (
                  <tr key={route.id} className="border-b">
                    <td className="px-2 py-4 whitespace-nowrap">{formatOperationalDay(routeOperationalDay(route))}</td>
                    <td className="px-2 py-4">
                      <Link to="/admin/rotas/$id" params={{ id: route.id }} className="font-semibold text-primary hover:underline">
                        {executionLabel(route)} · {route.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{collaboratorName(route.collaboratorId)} · {countEvents(route.id, "chegada_unidade")} chegadas · {countEvents(route.id, "saida_unidade")} saídas</p>
                    </td>
                    <td className="px-2">{route.status === "atribuida" ? "Não executada" : <RoutePill s={route.status} />}</td>
                    <td className="px-2 whitespace-nowrap">{formatOperationalDateTime(route.startedAt)}</td>
                    <td className="px-2 whitespace-nowrap">{formatOperationalDateTime(route.finishedAt)}</td>
                    <td className="px-2 whitespace-nowrap">{route.startedAt && route.finishedAt ? fmtDuration(route.startedAt, route.finishedAt) : "—"}</td>
                    <td className="px-2 tabular-nums">{countEvents(route.id, "ocorrencia")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {executionPageCount > 1 && (
          <div className="print-hidden flex items-center justify-end gap-3">
            <Button variant="outline" disabled={executionPage === 0} onClick={() => setExecutionPage((page) => page - 1)}>Anterior</Button>
            <span className="text-sm">Página {executionPage + 1} de {executionPageCount}</span>
            <Button variant="outline" disabled={executionPage + 1 >= executionPageCount} onClick={() => setExecutionPage((page) => page + 1)}>Próxima</Button>
          </div>
        )}
      </section>

      <section aria-labelledby="historico-ocorrencias" className="mt-10 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="historico-ocorrencias" className="text-xl font-bold">Ocorrências registradas</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Data, horário, colaborador, rota e descrição, inclusive cancelamentos de sub-rotas.
            </p>
          </div>
          <Button variant="outline" onClick={exportOccurrences} disabled={!occurrences.length || invalid}>
            <Download /> Exportar ocorrências CSV
          </Button>
        </div>
        {loading ? <p className="text-sm text-muted-foreground">Carregando ocorrências…</p> :
        occurrences.length === 0 ? (
          <p className="rounded-lg border p-5 text-sm text-muted-foreground">Nenhuma ocorrência de dias anteriores no período selecionado.</p>
        ) : (
          <div className="divide-y rounded-xl border-2 border-foreground/30 bg-card px-4">
            {shownOccurrences.map((event) => {
              const route = routeById.get(event.routeId);
              return (
                <article key={event.id} className="grid gap-2 py-4 md:grid-cols-[160px_1fr]">
                  <time className="text-sm font-semibold tabular-nums" dateTime={event.createdAt}>
                    {formatOperationalDateTime(event.createdAt)}
                  </time>
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold">{event.category ?? "Ocorrência"}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">{event.note || "Sem descrição."}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {route ? executionLabel(route) + " · " + route.name : "Execução " + event.routeId}
                      {" · "}{collaboratorName(event.collaboratorId)}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {occurrencePageCount > 1 && (
          <div className="print-hidden flex items-center justify-end gap-3">
            <Button variant="outline" disabled={occurrencePage === 0} onClick={() => setOccurrencePage((page) => page - 1)}>Anterior</Button>
            <span className="text-sm">Página {occurrencePage + 1} de {occurrencePageCount}</span>
            <Button variant="outline" disabled={occurrencePage + 1 >= occurrencePageCount} onClick={() => setOccurrencePage((page) => page + 1)}>Próxima</Button>
          </div>
        )}
      </section>
      <p className="mt-6 text-xs text-muted-foreground">
        Referência de data: America/Fortaleza (São Luís). Os eventos entram na data em que ocorreram, mesmo que o APK sincronize depois. A duração corresponde ao intervalo entre início e fim registrados. Execuções não iniciadas ou canceladas sem início não possuem duração.
      </p>
    </div>
  );
}
