import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  History,
  MapPinCheck,
  PlayCircle,
  UserCheck,
} from "lucide-react";
import { useStore, fmtDateTime, fmtDuration } from "@/lib/store";
import { overviewIndicators } from "@/features/dashboard/overview-indicators";
import { splitDashboardRoutes } from "@/features/dashboard/dashboard-routes";
import { PageHeader } from "@/components/admin-ui";
import { DemoTag, RoutePill, SyncPill } from "@/components/status";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Visão geral — Painel administrativo" },
      {
        name: "description",
        content: "Resumo operacional e acompanhamento das rotas do protótipo.",
      },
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

const surface =
  "rounded-xl border border-foreground/15 bg-card shadow-[0_2px_12px_rgba(0,0,0,0.04)]";

function Overview() {
  const { state } = useStore();
  const { routes, collaborators, vehicles, events } = state;
  const indicators = overviewIndicators(state);
  const { active, history } = splitDashboardRoutes(routes);
  const known = events.filter(
    (event) => event.sync === "enviado" || event.sync === "confirmado",
  );
  const recent = [...known]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);
  const collaboratorById = new Map(
    collaborators.map((collaborator) => [collaborator.id, collaborator]),
  );
  const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));

  const summary = [
    {
      label: "Rotas em andamento",
      value: indicators.routesInProgress,
      icon: PlayCircle,
      accent: "text-primary-strong",
    },
    {
      label: "Colaboradores disponíveis",
      value: indicators.availableCollaborators,
      icon: UserCheck,
      accent: "text-accent-strong",
    },
    {
      label: "Ocorrências",
      value: indicators.incidents,
      icon: AlertTriangle,
      accent: "text-warning",
    },
    {
      label: "Dados a validar",
      value: indicators.routesPendingValidation,
      icon: ClipboardCheck,
      accent: "text-foreground",
    },
  ];

  return (
    <>
      <PageHeader
        title="Visão geral"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            Acompanhamento das operações <DemoTag />
          </span>
        }
      />

      <section aria-label="Panorama geral" className={surface + " overflow-hidden"}>
        <dl className="grid grid-cols-2 md:grid-cols-4">
          {summary.map((item, index) => (
            <div
              key={item.label}
              className={
                "min-w-0 px-4 py-4 md:px-5 " +
                (index === 0
                  ? "border-b border-r border-foreground/10 md:border-b-0"
                  : index === 1
                    ? "border-b border-foreground/10 md:border-b-0 md:border-r"
                    : index === 2
                      ? "border-r border-foreground/10"
                      : "")
              }
            >
              <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
                <item.icon
                  className={"h-4 w-4 shrink-0 " + item.accent}
                  aria-hidden
                />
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
              Rotas
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {active.length} rota{active.length === 1 ? "" : "s"} em aberto ou em preparação
            </p>
          </div>
          <Link
            to="/admin/rotas"
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Gerenciar rotas <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        {active.length === 0 ? (
          <div className={surface + " p-6 text-sm text-muted-foreground"}>
            Nenhuma rota aberta ou em preparação.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {active.map((route) => {
              const collaborator = route.collaboratorId
                ? collaboratorById.get(route.collaboratorId)
                : undefined;
              const vehicle = route.vehicleId
                ? vehicleById.get(route.vehicleId)
                : undefined;
              const markers = known.filter(
                (event) => event.routeId === route.id && event.type === "marcador",
              ).length;

              return (
                <article key={route.id} className={surface + " flex min-w-0 flex-col p-5"}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-foreground">{route.code}</h3>
                      <p className="mt-0.5 text-sm text-muted-foreground">{route.name}</p>
                    </div>
                    <RoutePill s={route.status} />
                  </div>

                  <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-foreground/10 pt-4">
                    <div className="min-w-0">
                      <dt className="text-xs text-muted-foreground">ID da rota</dt>
                      <dd className="mt-1 break-all text-sm font-semibold">{route.id}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Número de pontos</dt>
                      <dd className="mt-1 text-sm font-semibold tabular-nums">{route.points.length}</dd>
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

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-foreground/10 pt-4 text-sm">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <MapPinCheck className="h-4 w-4" aria-hidden />
                      {markers} de {route.points.length} marcadores recebidos
                    </span>
                    <Link
                      to="/admin/rotas/$id"
                      params={{ id: route.id }}
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      Ver detalhes <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <details className={surface + " group mt-10 p-4 sm:p-5"}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm text-muted-foreground marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <History className="h-4 w-4" aria-hidden />
            <span className="font-semibold text-foreground">Histórico</span>
            <span>
              · {history.length} rota{history.length === 1 ? "" : "s"} encerrada{history.length === 1 ? "" : "s"}
            </span>
          </span>
          <span className="text-xs group-open:hidden">Exibir</span>
          <span className="hidden text-xs group-open:inline">Recolher</span>
        </summary>

        <div className="mt-5 grid gap-6 border-t border-foreground/10 pt-5 xl:grid-cols-2">
          <section aria-labelledby="historico-rotas">
            <h3 id="historico-rotas" className="text-sm font-semibold">
              Rotas anteriores
            </h3>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nenhuma rota encerrada.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-foreground/10">
                {history.map((route) => (
                  <li key={route.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <Link
                      to="/admin/rotas/$id"
                      params={{ id: route.id }}
                      className="min-w-0 text-sm text-primary hover:underline"
                    >
                      <span className="font-semibold">{route.code}</span>
                      <span className="text-muted-foreground"> · {route.name}</span>
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                      <RoutePill s={route.status} />
                      {route.startedAt && (
                        <span className="text-xs text-muted-foreground">
                          {route.finishedAt
                            ? fmtDuration(route.startedAt, route.finishedAt)
                            : "Execução não concluída"}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="historico-atividades">
            <h3 id="historico-atividades" className="flex items-center gap-2 text-sm font-semibold">
              <Activity className="h-4 w-4" aria-hidden />
              Atividades recentes recebidas
            </h3>
            {recent.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nenhuma atividade recebida.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-foreground/10">
                {recent.map((event) => {
                  const route = routes.find((item) => item.id === event.routeId);
                  return (
                    <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                      <span className="min-w-0 text-muted-foreground">
                        <span className="font-semibold text-foreground">
                          {typeLabel[event.type]}
                        </span>
                        {" · "}
                        {route?.code ?? "Rota indisponível"}
                        {" · "}
                        {fmtDateTime(event.createdAt)}
                      </span>
                      <SyncPill s={event.sync} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
        <p className="mt-5 border-t border-foreground/10 pt-4 text-xs text-muted-foreground">
          Contagens demonstrativas. Eventos apenas locais não entram no panorama
          até serem transmitidos; a validação continua simulada.
        </p>
      </details>
    </>
  );
}
