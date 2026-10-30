import { createFileRoute, Link } from "@tanstack/react-router";
import {
  PlayCircle,
  UserCheck,
  AlertTriangle,
  ClipboardCheck,
  MapPinCheck,
  ArrowRight,
} from "lucide-react";
import { useStore, fmtDateTime, fmtDuration } from "@/lib/store";
import { overviewIndicators } from "@/features/dashboard/overview-indicators";
import { PageHeader } from "@/components/admin-ui";
import { DemoTag, SyncPill, RoutePill } from "@/components/status";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Visão geral — Painel administrativo" },
      { name: "description", content: "Panorama demonstrativo de rotas, colaboradores, ocorrências e marcadores." },
      { property: "og:title", content: "Visão geral — Painel administrativo" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
});

const typeLabel = {
  inicio: "Início de execução",
  marcador: "Marcador de passagem",
  ocorrencia: "Ocorrência",
  localizacao: "Amostra de localização (simulada)",
  finalizacao: "Finalização",
} as const;

const card = "rounded-xl border border-foreground/15 bg-card p-5 shadow-[0_2px_12px_rgba(0,0,0,0.045)]";

function Overview() {
  const { state } = useStore();
  const { routes, events, collaborators } = state;
  const indicators = overviewIndicators(state);
  const known = events.filter((e) => e.sync === "enviado" || e.sync === "confirmado");
  const recent = [...known].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const executions = routes.filter((r) => r.startedAt);
  const name = (id?: string) => collaborators.find((c) => c.id === id)?.name ?? "Não identificado";

  const summary = [
    {
      label: "Rotas em andamento",
      value: indicators.routesInProgress,
      icon: PlayCircle,
      tone: "bg-primary-soft text-primary-strong",
      hint: "Execuções atualmente abertas",
    },
    {
      label: "Colaboradores disponíveis",
      value: indicators.availableCollaborators,
      icon: UserCheck,
      tone: "bg-accent-soft text-accent-strong",
      hint: "Ativos sem rota atribuída ou em andamento",
    },
    {
      label: "Ocorrências",
      value: indicators.incidents,
      icon: AlertTriangle,
      tone: "bg-warning-soft text-warning",
      hint: "Ocorrências conhecidas pelo ambiente central",
    },
    {
      label: "Rotas com informações pendentes de validação",
      value: indicators.routesPendingValidation,
      icon: ClipboardCheck,
      tone: "bg-muted text-foreground",
      hint: "Rotas distintas com confirmações ou alterações pendentes (simulado)",
    },
  ];

  return (
    <>
      <PageHeader
        title="Visão geral"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            Situação conhecida pelo ambiente central <DemoTag />
          </span>
        }
      />

      <section
        aria-labelledby="panorama-geral"
        className="overflow-hidden rounded-xl border border-foreground/15 bg-card shadow-[0_2px_12px_rgba(0,0,0,0.045)]"
      >
        <div className="border-b border-foreground/10 px-5 py-4">
          <h2 id="panorama-geral" className="text-lg font-bold">Panorama geral</h2>
          <p className="mt-1 text-sm text-muted-foreground">Indicadores operacionais do protótipo</p>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {summary.map((s) => (
            <div key={s.label} className="flex flex-col rounded-lg border border-foreground/10 bg-surface-2/40 p-4">
              <span className={"grid h-10 w-10 place-items-center rounded-lg " + s.tone}>
                <s.icon className="h-5 w-5" aria-hidden />
              </span>
              <p className="mt-4 font-display text-3xl font-bold tabular-nums">{s.value}</p>
              <h3 className="mt-1 text-sm font-semibold leading-snug">{s.label}</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{s.hint}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="mt-3 text-xs text-muted-foreground">
        Eventos somente locais não entram nas contagens até serem transmitidos.
        Validações e confirmações continuam simuladas; não são indicadores oficiais.
      </p>

      <div className="mt-7 grid gap-5 lg:grid-cols-12">
        <section className={card + " lg:col-span-4"} aria-labelledby="marcadores">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-success-soft text-success">
              <MapPinCheck className="h-5 w-5" aria-hidden />
            </span>
            <h2 id="marcadores" className="text-lg font-bold">Marcadores registrados</h2>
          </div>
          <p className="mt-5 font-display text-4xl font-bold tabular-nums">{indicators.markersRegistered}</p>
          <p className="mt-1 text-sm text-muted-foreground">Passagens conhecidas pelo ambiente central</p>
          <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-foreground/10 pt-4">
            <div>
              <dt className="text-xs text-muted-foreground">Confirmados</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-success">{indicators.markersConfirmed}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Aguardando confirmação</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">{indicators.markersAwaiting}</dd>
            </div>
          </dl>
        </section>

        <section className={card + " lg:col-span-8"} aria-labelledby="atividades">
          <h2 id="atividades" className="text-lg font-bold">Atividades recentes recebidas</h2>
          {recent.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Nenhuma atividade recebida até o momento.</p>
          ) : (
            <ul className="mt-4 divide-y divide-foreground/10">
              {recent.map((e) => {
                const r = routes.find((x) => x.id === e.routeId);
                const pt = r?.points.find((p) => p.id === e.pointId);
                return (
                  <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {typeLabel[e.type]}
                        {pt && <span className="font-normal text-muted-foreground"> · {pt.name}</span>}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {r?.code ?? "Rota não encontrada"} {r?.name ?? ""} · {name(e.collaboratorId)} · {fmtDateTime(e.createdAt)}
                      </p>
                    </div>
                    <SyncPill s={e.sync} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={card + " lg:col-span-12"} aria-labelledby="execucoes">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="execucoes" className="text-lg font-bold">Execuções</h2>
            <Link to="/admin/rotas" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
              Ver todas as rotas <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          {executions.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Nenhuma execução iniciada até o momento.</p>
          ) : (
            <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {executions.map((r) => (
                <li key={r.id}>
                  <Link
                    to="/admin/rotas/$id"
                    params={{ id: r.id }}
                    className="flex h-full items-center justify-between gap-3 rounded-lg border border-foreground/10 p-3 transition hover:border-primary/50 hover:bg-surface-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.code} · {r.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Tempo: {r.finishedAt
                          ? fmtDuration(r.startedAt, r.finishedAt)
                          : r.status === "em_andamento"
                            ? fmtDuration(r.startedAt, new Date().toISOString()) + " (parcial)"
                            : "não concluída"}
                      </p>
                    </div>
                    <RoutePill s={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
