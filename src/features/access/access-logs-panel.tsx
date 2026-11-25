import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputCls } from "@/components/admin-ui";
import { listAccessLogs } from "@/lib/access-logs.functions";
import { accessEventLabels } from "@/lib/access-log-schema";
const resultLabels: Record<string, string> = {
  success: "Sucesso",
  failure: "Falha",
  unknown: "Não registrado",
  requested: "Solicitado",
};
export function AccessLogsPanel() {
  const load = useServerFn(listAccessLogs);
  const [data, setData] = useState<Awaited<ReturnType<typeof listAccessLogs>> | null>(null);
  const [page, setPage] = useState(0),
    [search, setSearch] = useState(""),
    [event, setEvent] = useState(""),
    [result, setResult] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const response = await load({
          data: {
            page,
            search,
            event,
            result: result as "" | "success" | "failure" | "unknown" | "requested",
            from: from ? new Date(`${from}T00:00:00-03:00`).toISOString() : null,
            to: to
              ? new Date(new Date(`${to}T00:00:00-03:00`).getTime() + 86400000).toISOString()
              : null,
          },
        });
        if (alive) setData(response);
      } catch {
        if (alive) setError("Não foi possível atualizar os logs. Tente novamente.");
      } finally {
        if (alive) setBusy(false);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [page, search, event, result, from, to, revision, load]);
  return (
    <section
      role="tabpanel"
      id="access-logs-panel"
      aria-labelledby="access-logs-tab"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Logs de segurança e acesso</h2>
        <Button variant="outline" disabled={busy} onClick={() => setRevision((v) => v + 1)}>
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Rastreamento ativado em 11/11/2026. Logins anteriores não foram registrados. Sessão
        verificada não equivale a novo login; saídas indicam solicitação, não confirmação. Falhas de
        login e logins diretos do APK não são capturados.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm">
          Autor / conta / matrícula
          <input
            className={inputCls}
            value={search}
            maxLength={100}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className="text-sm">
          Ação
          <select
            className={inputCls}
            value={event}
            onChange={(e) => {
              setEvent(e.target.value);
              setPage(0);
            }}
          >
            <option value="">Todas</option>
            {Object.entries(accessEventLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Resultado
          <select
            className={inputCls}
            value={result}
            onChange={(e) => {
              setResult(e.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos</option>
            {Object.entries(resultLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          De
          <input
            type="date"
            className={inputCls}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className="text-sm">
          Até
          <input
            type="date"
            className={inputCls}
            value={to}
            min={from}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {busy && (
        <p role="status" className="text-sm text-muted-foreground">
          Atualizando registros…
        </p>
      )}
      {!busy && data?.rows.length === 0 && (
        <p className="border-y py-8 text-muted-foreground">
          Nenhum registro encontrado para estes filtros.
        </p>
      )}
      <div className="divide-y border-y" aria-busy={busy}>
        {data?.rows.map((row) => (
          <article
            key={row.id}
            className="grid gap-2 py-4 text-sm md:grid-cols-[180px_1fr_1fr_120px]"
          >
            <time className="text-muted-foreground">
              {new Date(row.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            </time>
            <div>
              <p className="font-semibold">{accessEventLabels[row.event] ?? row.event}</p>
              <p className="text-xs text-muted-foreground">
                {row.source === "legacy"
                  ? "Registro anterior"
                  : row.source === "verified_session"
                    ? "Sessão validada"
                    : "Serviço administrativo"}
              </p>
              {typeof row.details["phase"] === "string" && (
                <p className="text-xs">
                  Etapa:{" "}
                  {(
                    {
                      password: "Senha",
                      linked: "Vínculo",
                      sent: "Envio",
                      authorization: "Autorização",
                      invite: "Convite",
                    } as Record<string, string>
                  )[row.details["phase"]] ?? row.details["phase"]}
                </p>
              )}
            </div>
            <div className="min-w-0 break-words">
              <p>Autor: {row.actor}</p>
              <p className="text-muted-foreground">
                Alvo: {row.target}
                {row.matricula ? ` · ${row.matricula}` : ""}
              </p>
            </div>
            <span
              className={
                row.result === "failure"
                  ? "text-danger"
                  : row.result === "success"
                    ? "text-success"
                    : "text-muted-foreground"
              }
            >
              {resultLabels[row.result] ?? row.result}
            </span>
          </article>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span>
          {data?.total ?? 0} registros · Página {page + 1} de{" "}
          {Math.max(1, Math.ceil((data?.total ?? 0) / 25))}
        </span>
        <div className="flex gap-2">
          <Button
            aria-label="Página anterior"
            variant="outline"
            disabled={busy || page === 0}
            onClick={() => setPage((v) => v - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            aria-label="Próxima página"
            variant="outline"
            disabled={busy || (page + 1) * 25 >= (data?.total ?? 0)}
            onClick={() => setPage((v) => v + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}
