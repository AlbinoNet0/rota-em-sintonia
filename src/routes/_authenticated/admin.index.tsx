import { createFileRoute, Link } from "@tanstack/react-router";
import { PlayCircle, UserCheck, AlertTriangle, MapPinCheck, CloudUpload, ArrowRight } from "lucide-react";
import { useStore, fmtDateTime, fmtDuration } from "@/lib/store";
import { PageHeader } from "@/components/admin-ui";
import { DemoTag, SyncPill, RoutePill } from "@/components/status";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Visão geral — Painel administrativo" },
      { name: "description", content: "Acompanhamento demonstrativo de rotas, ocorrências e marcadores de passagem." },
      { property: "og:title", content: "Visão geral — Painel administrativo" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: "Acompanhamento demonstrativo de rotas e eventos." },
    ],
  }),
  component: Overview,
});

const typeLabel = { inicio: "Início de execução", marcador: "Marcador de passagem", ocorrencia: "Ocorrência", localizacao: "Amostra de localização (simulada)", finalizacao: "Finalização" } as const;

function Overview() {
  const { state } = useStore();
  const { routes, events, collaborators } = state;
                                                                     
  const known = events.filter((e) => e.sync === "enviado" || e.sync === "confirmado");
  const confirmed = known.filter((e) => e.sync === "confirmado");
  const awaiting = known.filter((e) => e.sync === "enviado");
  const pendingChanges = state.changes.filter((c) => ["criada", "transmitida", "recebida"].includes(c.status));

  const stats = [
    { label: "Rotas em andamento", value: routes.filter((r) => r.status === "em_andamento").length, icon: PlayCircle, tone: "bg-primary-soft text-primary-strong" },
    { label: "Disponíveis ou atribuídas", value: routes.filter((r) => r.status === "disponivel" || r.status === "atribuida").length, icon: UserCheck, tone: "bg-accent-soft text-accent-strong" },
    { label: "Ocorrências confirmadas", value: confirmed.filter((e) => e.type === "ocorrencia").length, icon: AlertTriangle, tone: "bg-warning-soft text-warning" },
    { label: "Marcadores confirmados", value: confirmed.filter((e) => e.type === "marcador").length, icon: MapPinCheck, tone: "bg-success-soft text-success" },
    { label: "Aguardando confirmação", value: awaiting.length + pendingChanges.length, icon: CloudUpload, tone: "bg-muted text-muted-foreground" },
  ];
  const name = (id?: string) => collaborators.find((c) => c.id === id)?.name ?? "—";
  const recent = [...known].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);

  return (
    <>
      <PageHeader title="Visão geral" subtitle={<span className="flex flex-wrap items-center gap-2">Situação conhecida pelo ambiente central <DemoTag /></span>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="card-surface p-5">
            <span className={`grid h-10 w-10 place-items-center rounded-lg ${s.tone}`}><s.icon className="h-5 w-5" aria-hidden /></span>
            <p className="mt-4 font-display text-3xl font-bold">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Eventos ainda registrados apenas no dispositivo não aparecem aqui até serem transmitidos. Contagens demonstrativas, não indicadores oficiais.</p>

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <section className="card-surface p-5 xl:col-span-2" aria-labelledby="ativ">
          <h2 id="ativ" className="text-lg font-bold">Atividades recentes recebidas</h2>
          <ul className="mt-4 divide-y">
            {recent.map((e) => {
              const r = routes.find((x) => x.id === e.routeId);
              const pt = r?.points.find((p) => p.id === e.pointId);
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-semibold">{typeLabel[e.type]}{pt && <span className="font-normal text-muted-foreground"> · {pt.name}</span>}</p>
                    <p className="text-sm text-muted-foreground">{r?.code} {r?.name} · {name(e.collaboratorId)} · {fmtDateTime(e.createdAt)}</p>
                  </div>
                  <SyncPill s={e.sync} />
                </li>
              );
            })}
          </ul>
        </section>
        <section className="card-surface p-5" aria-labelledby="exec">
          <h2 id="exec" className="text-lg font-bold">Execuções</h2>
          <ul className="mt-4 space-y-3">
            {routes.filter((r) => r.startedAt).map((r) => (
              <li key={r.id}>
                <Link to="/admin/rotas/$id" params={{ id: r.id }} className="flex items-center justify-between gap-2 rounded-lg border p-3 hover:border-primary/50 hover:bg-surface-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.code} · {r.name}</p>
                    <p className="text-xs text-muted-foreground">Tempo: {r.finishedAt ? fmtDuration(r.startedAt, r.finishedAt) : r.status === "em_andamento" ? `${fmtDuration(r.startedAt, new Date().toISOString())} (parcial)` : "não concluída"}</p>
                  </div>
                  <RoutePill s={r.status} />
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/admin/rotas" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">Ver todas as rotas <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </section>
      </div>
    </>
  );
}
