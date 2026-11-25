import { createFileRoute, Link } from "@tanstack/react-router";
import { subrouteAdminQueryOptions } from "@/lib/admin-queries";
import { formatRouteDisplayNumber } from "@/lib/route-identifiers";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  MapPinCheck,
  PlayCircle,
} from "lucide-react";
import { fmtDateTime, fmtDuration } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { overviewIndicators } from "@/features/dashboard/overview-indicators";
import { splitDashboardMotherRoutes } from "@/features/dashboard/dashboard-routes";
import {
  isEventFromDay,
  isRouteFromDay,
  formatOperationalDay,
} from "@/features/dashboard/operational-day";
import { useOperationalToday } from "@/features/dashboard/use-operational-today";
import { PageHeader } from "@/components/admin-ui";
import { RoutePill, SyncPill } from "@/components/status";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Visão geral — Painel administrativo" },
      {
        name: "description",
        content: "Resumo operacional e acompanhamento das rotas.",
      },
      { property: "og:title", content: "Visão geral — Painel administrativo" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.fetchQuery(subrouteAdminQueryOptions()),
  component: Overview,
});

const typeLabel = {
  inicio: "Início de execução",
  marcador: "Marcador de passagem",
  ocorrencia: "Ocorrência",
  localizacao: "Amostra de localização",
  finalizacao: "Finalização",
} as const;

const surface =
  "rounded-xl border-2 border-foreground/40 bg-card shadow-[0_4px_14px_rgba(0,0,0,0.06)]";

function Overview() {
  const motherData = Route.useLoaderData();
  const { data: state } = useOperations();
  const today = useOperationalToday();
  const { routes, collaborators, vehicles, events } = state;
  // A Visão geral mostra somente o dia corrente. Os demais registros não são apagados.
  const todayRoutes = routes.filter((route) => isRouteFromDay(route, today));
  const todayIds = new Set(todayRoutes.map((route) => route.id));
  const todayEvents = events.filter((event) => isEventFromDay(event, today));
  const todayChanges = state.changes.filter((change) => todayIds.has(change.routeId));
  const indicators = overviewIndicators({
    ...state,
    routes: todayRoutes,
    events: todayEvents,
    changes: todayChanges,
  });
  const grouped = splitDashboardMotherRoutes(
    todayRoutes,
    motherData.routeGroups,
    motherData.subroutes,
  );
  const active = grouped.active.filter((route) => route.memberRouteIds.length > 0);
  const completedToday = todayRoutes.filter(
    (route) => route.status === "finalizada" || route.status === "incompleta",
  );
  const known = todayEvents.filter(
    (event) => event.sync === "enviado" || event.sync === "confirmado",
  );
  const parentForEvent = (routeId: string) =>
    routes.find((item) => item.id === routeId)?.routeGroupId ?? routeId;
  const pendingMotherCount = new Set([
    ...known
      .filter((event) => event.sync === "enviado")
      .map((event) => parentForEvent(event.routeId)),
    ...todayChanges
      .filter((change) => ["criada", "transmitida", "recebida"].includes(change.status))
      .map((change) => parentForEvent(change.routeId)),
  ]).size;
  const recent = [...known].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const collaboratorById = new Map(
    collaborators.map((collaborator) => [collaborator.id, collaborator]),
  );
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));

  const summary = [
    {
      label: "Rotas em andamento",
      value: active.filter((route) => route.status === "em_andamento").length,
      icon: PlayCircle,
      accent: "text-primary-strong",
    },
    {
      label: "Ocorrências",
      value: indicators.incidents,
      icon: AlertTriangle,
      accent: "text-warning",
    },
    {
      label: "Dados a validar",
      value: pendingMotherCount,
      icon: ClipboardCheck,
      accent: "text-foreground",
    },
    {
      label: "Encerradas hoje",
      value: completedToday.length,
      icon: Activity,
      accent: "text-primary-strong",
    },
  ];

  return (
    <>
      <PageHeader
        title="Visão geral"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            Operações de hoje · {formatOperationalDay(today)}
          </span>
        }
      />

      <section aria-label="Panorama geral" className={surface + " overflow-hidden"}>
        <dl className="grid grid-cols-2 md:grid-cols-4">
          {summary.map((item) => (
            <div
              key={item.label}
              className="min-w-0 border-b border-foreground/20 px-4 py-4 md:border-b-0 md:border-r md:last:border-r-0"
            >
              <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
                <item.icon className={"h-4 w-4 shrink-0 " + item.accent} aria-hidden />
                {item.label}
              </dt>
              <dd className="mt-2 font-display text-3xl font-bold tabular-nums leading-none">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="rotas-atuais" className="mt-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="rotas-atuais" className="text-xl font-bold">
              Rotas de hoje
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {active.length} rota{active.length === 1 ? "" : "s"} com execução prevista ou em
              andamento hoje
            </p>
          </div>
          <Link
            to="/admin/roteiros"
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Gerenciar rotas <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        {active.length === 0 ? (
          <div className={surface + " p-6 text-sm text-muted-foreground"}>
            Nenhuma rota aberta para hoje.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {active.map((route) => {
              const collaborator = route.collaboratorId
                ? collaboratorById.get(route.collaboratorId)
                : undefined;
              const vehicle = route.vehicleId ? vehicleById.get(route.vehicleId) : undefined;
              const markers = known.filter(
                (event) =>
                  route.memberRouteIds.includes(event.routeId) && event.type === "marcador",
              ).length;

              return (
                <article key={route.id} className={surface + " flex min-w-0 flex-col p-5"}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {route.isMotherGroup ? "Rota-mãe" : "Rota"}
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-foreground">{route.name}</h3>
                      <p className="mt-0.5 text-sm font-semibold text-primary">{route.code}</p>
                    </div>
                    <RoutePill s={route.status} />
                  </div>

                  <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-foreground/20 pt-4">
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">
                        {route.isMotherGroup ? "Sub-rotas" : "ID da rota"}
                      </dt>
                      <dd className="mt-1 text-sm font-semibold tabular-nums">
                        {route.isMotherGroup
                          ? route.subrouteCount
                          : formatRouteDisplayNumber(route.displayNumber)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Número de pontos</dt>
                      <dd className="mt-1 text-sm font-semibold tabular-nums">
                        {route.points.length}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">Colaborador</dt>
                      <dd className="mt-1 break-words text-sm font-semibold">
                        {collaborator?.name ?? "Não atribuído"}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">Veículo</dt>
                      <dd className="mt-1 text-sm font-semibold">
                        {vehicle ? (
                          <>
                            <span className="block">{vehicle.plate}</span>
                            <span className="block text-xs font-normal text-muted-foreground">
                              {vehicle.model}
                            </span>
                          </>
                        ) : (
                          "Não atribuído"
                        )}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-foreground/20 pt-4 text-sm">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <MapPinCheck className="h-4 w-4" aria-hidden />
                      {markers} de {route.points.length} marcadores recebidos
                    </span>
                    {route.isMotherGroup ? (
                      <Link
                        to="/admin/roteiros"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        Ver detalhes <ArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    ) : (
                      <Link
                        to="/admin/rotas/$id"
                        params={{ id: route.id }}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        Ver detalhes <ArrowRight className="h-4 w-4" aria-hidden />
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {completedToday.length > 0 && (
        <section aria-labelledby="encerradas-hoje" className="mt-9">
          <h2 id="encerradas-hoje" className="mb-3 text-lg font-bold">
            Execuções encerradas hoje
          </h2>
          <div className={surface + " divide-y divide-foreground/10 px-4"}>
            {completedToday.map((route) => (
              <div
                key={route.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <Link
                    to="/admin/rotas/$id"
                    params={{ id: route.id }}
                    className="text-sm font-semibold text-primary hover:underline"
                  >
                    {route.code} · {route.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {route.startedAt && route.finishedAt
                      ? fmtDuration(route.startedAt, route.finishedAt)
                      : "Sem tempo de execução concluído"}
                  </p>
                </div>
                <RoutePill s={route.status} />
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="atividades-hoje" className={surface + " mt-9 p-4 sm:p-5"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="atividades-hoje" className="flex items-center gap-2 text-lg font-bold">
            <Activity className="h-5 w-5" aria-hidden />
            Atividades de hoje
          </h2>
          <Link
            to="/admin/relatorios"
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Histórico em Relatórios <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum evento recebido hoje.</p>
        ) : (
          <ul className="mt-3 divide-y divide-foreground/10">
            {recent.map((event) => {
              const route = routes.find((item) => item.id === event.routeId);
              return (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                >
                  <span className="min-w-0 text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {typeLabel[event.type as keyof typeof typeLabel] ?? event.type}
                    </span>
                    {" · "}
                    {motherData.routeGroups.find((group) => group.id === route?.routeGroupId)
                      ?.code ??
                      route?.code ??
                      "Rota indisponível"}
                    {" · "}
                    {fmtDateTime(event.createdAt)}
                    {event.type === "ocorrencia" && event.note && (
                      <span className="mt-1 block text-foreground">{event.note}</span>
                    )}
                  </span>
                  <SyncPill s={event.sync} />
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 border-t border-foreground/20 pt-3 text-xs text-muted-foreground">
          À meia-noite, este resumo passa a mostrar somente o novo dia. Ocorrências e execuções
          anteriores permanecem disponíveis em Relatórios. Eventos offline aparecem quando o
          servidor os recebe.
        </p>
      </section>
    </>
  );
}
