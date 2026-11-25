import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Send, FileEdit, XCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { fmtDateTime, fmtDuration, type OpEvent, type Point } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { createRouteChange, closeRouteChange, loadRouteTrack } from "@/lib/operations.functions";
import { pageHead } from "@/lib/page-head";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { RoutePill, ChangePill, changeLabel, EmptyState } from "@/components/status";
import { Button } from "@/components/ui/button";
import { PointEditor } from "@/components/point-editor";
import { RouteTrackAnalysis } from "@/components/route-track-analysis";
import { EventList } from "@/components/event-list";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
export const Route = createFileRoute("/_authenticated/admin/rotas/$id")({
  head: () =>
    pageHead(
      "Acompanhamento da rota",
      "Execução, marcadores recebidos, ocorrências e alterações confirmadas pelo aplicativo operacional.",
    ),
  component: Detail,
});
function scheduledDateLabel(value: string) {
  return new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}
function Detail() {
  const { id } = Route.useParams();
  const { data: state, loading, refresh } = useOperations();
  const createCall = useServerFn(createRouteChange);
  const closeCall = useServerFn(closeRouteChange);
  const loadTrackCall = useServerFn(loadRouteTrack);
  const route = state.routes.find((r) => r.id === id);
  const [editing, setEditing] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const [description, setDescription] = useState("");
  const [responseSeconds, setResponseSeconds] = useState("0");
  const [error, setError] = useState("");
  const [trackEvents, setTrackEvents] = useState<OpEvent[]>([]);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState("");
  const events = state.events.filter(
    (e) => e.routeId === id && (e.sync === "enviado" || e.sync === "confirmado"),
  );
  const operationalEvents = events.filter((e) => e.type !== "localizacao");
  const changes = state.changes.filter((c) => c.routeId === id);
  const pending = changes.some((c) => ["criada", "transmitida", "recebida"].includes(c.status));
  useEffect(() => {
    if (route?.status !== "finalizada" || !route.startedAt || !route.finishedAt) {
      setTrackEvents([]);
      setTrackLoading(false);
      setTrackError("");
      return;
    }
    const duration = Date.parse(route.finishedAt) - Date.parse(route.startedAt);
    if (!Number.isFinite(duration) || duration < 0 || duration > 8 * 60 * 60 * 1000) {
      setTrackEvents([]);
      setTrackLoading(false);
      setTrackError("");
      return;
    }

    let current = true;
    setTrackLoading(true);
    setTrackError("");
    loadTrackCall({ data: { routeId: id } })
      .then((loadedEvents) => {
        if (current) setTrackEvents(loadedEvents);
      })
      .catch(() => {
        if (current) {
          setTrackError(
            "Não foi possível carregar o percurso GPS. Atualize a página ou tente novamente.",
          );
        }
      })
      .finally(() => {
        if (current) setTrackLoading(false);
      });
    return () => {
      current = false;
    };
  }, [id, route?.status, route?.startedAt, route?.finishedAt, loadTrackCall]);

  if (!route && loading) return <p className="text-sm text-muted-foreground">Carregando rota…</p>;
  if (!route)
    return (
      <>
        <Button asChild variant="ghost">
          <Link to="/admin/rotas">
            <ArrowLeft />
            Voltar às rotas
          </Link>
        </Button>
        <EmptyState title="Rota não encontrada" />
      </>
    );

  return (
    <>
      <Button asChild variant="link" className="mb-4 px-0">
        <Link to="/admin/rotas">
          <ArrowLeft />
          Rotas e atribuições
        </Link>
      </Button>
      <PageHeader
        title={`${route.code} · ${route.name}`}
        subtitle={
          <div className="mt-2 flex flex-wrap gap-2">
            <RoutePill s={route.status} />
            {route.archivedAt && (
              <span className="rounded border px-2 py-1 text-xs font-semibold">Arquivada</span>
            )}
            {route.scheduledAt && (
              <span className="text-sm text-muted-foreground">
                Execução programada: {scheduledDateLabel(route.scheduledAt)}
              </span>
            )}
            {route.recurrence && (
              <span className="text-sm text-muted-foreground">
                Periodicidade{" "}
                {route.archivedAt
                  ? "suspensa por arquivamento"
                  : route.recurrence.active
                    ? "ativa"
                    : "pausada"}{" "}
                · {route.recurrence.scheduledTime}
              </span>
            )}
          </div>
        }
        actions={
          !route.archivedAt &&
          route.status === "em_andamento" && (
            <Button
              disabled={pending}
              onClick={() => {
                setPoints(route.points.map((p) => ({ ...p })));
                setDescription("");
                setResponseSeconds("0");
                setError("");
                setEditing(true);
              }}
            >
              <FileEdit />
              Solicitar alteração
            </Button>
          )
        }
      />
      <dl className="mb-8 grid gap-5 border-y py-5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [
            "Responsável",
            state.collaborators.find((c) => c.id === route.collaboratorId)?.name ?? "Não atribuído",
          ],
          [
            "Veículo",
            state.vehicles.find((v) => v.id === route.vehicleId)?.plate ?? "Não associado",
          ],
          ["Início confirmado", fmtDateTime(route.startedAt)],
          [
            "Tempo de execução",
            route.finishedAt
              ? fmtDuration(route.startedAt, route.finishedAt)
              : route.status === "em_andamento"
                ? `${fmtDuration(route.startedAt, new Date().toISOString())} (parcial)`
                : "Não concluída",
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <RouteTrackAnalysis
        route={route}
        events={[...events, ...trackEvents]}
        trackLoading={trackLoading}
        trackError={trackError}
      />
      <div className="grid gap-8 xl:grid-cols-[1fr_1.3fr]">
        <section>
          <h2 className="text-lg font-bold">
            Sequência vigente{" "}
            <span className="text-sm font-normal text-muted-foreground">
              · versão {route.version}
            </span>
          </h2>
          <ol className="mt-4">
            {route.points.map((point, index) => {
              const arrival = events.find(
                (e) => e.type === "chegada_unidade" && e.pointId === point.id,
              );
              const departure = events.find(
                (e) => e.type === "saida_unidade" && e.pointId === point.id,
              );
              const passed = events.some(
                (e) => e.type === "marcador" && e.pointId === point.id && e.sync === "confirmado",
              );
              const complete = !!departure || passed;
              return (
                <li key={point.id} className="flex gap-3 border-l-2 border-primary/25 pb-6 pl-4">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${complete ? "bg-success-soft text-success" : "bg-primary-soft text-primary-strong"}`}
                  >
                    {complete ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{point.name}</p>
                    <p className="text-sm text-muted-foreground">{point.address}</p>
                    {arrival ? (
                      <p className="mt-1 text-xs text-primary">
                        Chegada registrada · {fmtDateTime(arrival.createdAt)}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-muted-foreground">Aguardando chegada</p>
                    )}
                    {departure ? (
                      <p className="text-xs text-success">
                        Saída registrada · {fmtDateTime(departure.createdAt)}
                      </p>
                    ) : arrival ? (
                      <p className="text-xs text-muted-foreground">Aguardando saída</p>
                    ) : null}
                    {passed && !arrival && (
                      <p className="mt-1 text-xs text-success">Marcador de passagem registrado</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <section>
          <h2 className="text-lg font-bold">Histórico recebido</h2>
          <EventList events={operationalEvents} points={route.points} />
        </section>
      </div>
      <section className="mt-8 border-t pt-6">
        <h2 className="text-lg font-bold">Solicitações de alteração</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          A sequência vigente só muda após confirmação do aplicativo do colaborador.
        </p>
        {!changes.length ? (
          <div className="mt-4">
            <EmptyState title="Nenhuma solicitação de alteração" />
          </div>
        ) : (
          <div className="mt-4 divide-y">
            {[...changes].reverse().map((change) => (
              <article key={change.id} className="py-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="mb-2 font-semibold">{change.description}</p>
                    <div className="overflow-x-auto pb-1">
                      <ChangePill s={change.status} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {["criada", "transmitida", "recebida"].includes(change.status) && (
                      <Button
                        variant="outline"
                        onClick={async () => {
                          const r = await closeCall({ data: { changeId: change.id } });
                          if (r.ok) {
                            await refresh();
                            toast.info("Solicitação encerrada sem aplicação");
                          } else toast.error(r.message);
                        }}
                      >
                        <XCircle />
                        Encerrar sem aplicação
                      </Button>
                    )}
                  </div>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  Sequência solicitada: {change.newPoints.map((p) => p.name).join(" → ")}
                </p>
                <ol className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                  {change.history.map((h, i) => (
                    <li key={i}>
                      {changeLabel[h.status]} · {fmtDateTime(h.at)}
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        )}
      </section>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Solicitar alteração · {route.code}</DialogTitle>
            <DialogDescription>
              A solicitação não modifica a rota até a confirmação do aplicativo.
            </DialogDescription>
          </DialogHeader>
          <Field id="change-note" label="Motivo da alteração">
            <textarea
              id="change-note"
              className={inputCls}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field
            id="change-expiry"
            label="Expiração automática"
            hint="Contada a partir da criação; a solicitação expira no servidor se não for respondida."
          >
            <select
              id="change-expiry"
              className={inputCls}
              value={responseSeconds}
              onChange={(e) => setResponseSeconds(e.target.value)}
            >
              <option value="0">Desativada</option>
              <option value="10">10 segundos</option>
              <option value="30">30 segundos</option>
              <option value="60">60 segundos</option>
            </select>
          </Field>
          <PointEditor points={points} onChange={setPoints} locationsEnabled={false} />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
            <Button
              onClick={async () => {
                if (
                  !description.trim() ||
                  !points.length ||
                  points.some((p) => !p.name.trim() || !p.address.trim())
                ) {
                  setError("Informe o motivo e preencha todos os pontos.");
                  return;
                }
                const r = await createCall({
                  data: {
                    routeId: id,
                    description: description.trim(),
                    points,
                    expiresInSeconds: Number(responseSeconds),
                  },
                });
                if (!r.ok) {
                  setError(r.message);
                  return;
                }
                await refresh();
                setEditing(false);
                toast.success("Solicitação disponível para o aplicativo na próxima sincronização");
              }}
            >
              Criar solicitação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
