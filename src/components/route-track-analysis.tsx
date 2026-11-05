import { useMemo } from "react";
import type { OpEvent, Route as RouteRecord } from "@/lib/store";

const MAX_ROUTE_DURATION_MS = 8 * 60 * 60 * 1000;
const TILE_SIZE = 256;
const MAP_WIDTH = 960;
const MAP_HEIGHT = 540;

type TrackCoordinate = {
  lat: number;
  lng: number;
  at: string;
  accuracy: number;
  marker?: "start" | "stop" | "finish" | undefined;
  label?: string | undefined;
};

type PlottedCoordinate = TrackCoordinate & { x: number; y: number };
type MapTile = { key: string; x: number; y: number; left: number; top: number };

function toWorld(lat: number, lng: number, zoom: number) {
  const scale = TILE_SIZE * 2 ** zoom;
  const safeLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sin = Math.sin((safeLat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function fitMap(points: TrackCoordinate[]) {
  if (!points.length) return null;

  let zoom = 18;
  let projected = points.map((point) => toWorld(point.lat, point.lng, zoom));
  for (; zoom > 3; zoom -= 1) {
    projected = points.map((point) => toWorld(point.lat, point.lng, zoom));
    const xs = projected.map((point) => point.x);
    const ys = projected.map((point) => point.y);
    if (
      Math.max(...xs) - Math.min(...xs) <= MAP_WIDTH - 160 &&
      Math.max(...ys) - Math.min(...ys) <= MAP_HEIGHT - 160
    ) {
      break;
    }
  }

  projected = points.map((point) => toWorld(point.lat, point.lng, zoom));
  const xs = projected.map((point) => point.x);
  const ys = projected.map((point) => point.y);
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const plotted: PlottedCoordinate[] = points.map((point, index) => ({
    ...point,
    x: projected[index]!.x - centerX + MAP_WIDTH / 2,
    y: projected[index]!.y - centerY + MAP_HEIGHT / 2,
  }));

  const firstTileX = Math.floor((centerX - MAP_WIDTH / 2) / TILE_SIZE);
  const lastTileX = Math.floor((centerX + MAP_WIDTH / 2) / TILE_SIZE);
  const firstTileY = Math.floor((centerY - MAP_HEIGHT / 2) / TILE_SIZE);
  const lastTileY = Math.floor((centerY + MAP_HEIGHT / 2) / TILE_SIZE);
  const tileCount = 2 ** zoom;
  const tiles: MapTile[] = [];

  for (let tileX = firstTileX; tileX <= lastTileX; tileX += 1) {
    for (let tileY = firstTileY; tileY <= lastTileY; tileY += 1) {
      if (tileY < 0 || tileY >= tileCount) continue;
      tiles.push({
        key: `${zoom}/${tileX}/${tileY}`,
        x: ((tileX % tileCount) + tileCount) % tileCount,
        y: tileY,
        left: tileX * TILE_SIZE - centerX + MAP_WIDTH / 2,
        top: tileY * TILE_SIZE - centerY + MAP_HEIGHT / 2,
      });
    }
  }

  return { zoom, plotted, tiles };
}

function distanceInMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const lat1 = radians(a.lat);
  const lat2 = radians(b.lat);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const safeValue = Math.max(0, Math.min(1, value));
  return 6371000 * 2 * Math.atan2(Math.sqrt(safeValue), Math.sqrt(1 - safeValue));
}

function hasValidCoordinates(
  event: OpEvent,
): event is OpEvent & { coords: NonNullable<OpEvent["coords"]> } {
  const coords = event.coords;
  return (
    !!coords &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  );
}

function formatDuration(milliseconds: number | null) {
  if (milliseconds == null || !Number.isFinite(milliseconds) || milliseconds < 0) return "—";
  const minutes = Math.floor(milliseconds / 60000);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours}h ${remainder}min` : `${remainder} min`;
}

function formatDistance(meters: number) {
  if (!Number.isFinite(meters) || meters <= 0) return "—";
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function formatTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function Marker({ point }: { point: PlottedCoordinate }) {
  const color =
    point.marker === "start" ? "#16875B" : point.marker === "finish" ? "#D64646" : "#D18A16";
  return (
    <g>
      <circle cx={point.x} cy={point.y} r="15" fill="white" opacity="0.95" />
      <circle cx={point.x} cy={point.y} r="11" fill={color} />
      <text
        x={point.x}
        y={point.y}
        dy="0.35em"
        fill="white"
        fontSize="10"
        fontWeight="700"
        textAnchor="middle"
      >
        {point.label}
      </text>
    </g>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

export function RouteTrackAnalysis({
  route,
  events,
  trackLoading,
  trackError,
}: {
  route: RouteRecord;
  events: OpEvent[];
  trackLoading?: boolean;
  trackError?: string;
}) {
  const localizationEvents = events.filter((event) => event.type === "localizacao");
  const locations = localizationEvents.filter(hasValidCoordinates);
  const locationsWithAccuracy = locations.filter((event) => event.coords.acc > 0);
  const validLocations = locations.filter(
    (event) => event.coords.acc <= 0 || event.coords.acc <= 100,
  );
  const accurateLocations = locationsWithAccuracy.filter((event) => event.coords.acc <= 35);
  const startEvent = events.find((event) => event.type === "inicio");
  const finishEvent = events.find((event) => event.type === "finalizacao");
  const startedAt = route.startedAt ?? startEvent?.createdAt;
  const finishedAt = route.finishedAt ?? finishEvent?.createdAt;
  const durationMs =
    startedAt && finishedAt ? Date.parse(finishedAt) - Date.parse(startedAt) : null;
  const exceededLimit = durationMs != null && durationMs > MAX_ROUTE_DURATION_MS;

  const trace = useMemo(() => {
    const locationsForTrace: TrackCoordinate[] = validLocations.map((event) => ({
      lat: event.coords.lat,
      lng: event.coords.lng,
      at: event.createdAt,
      accuracy: event.coords.acc,
    }));
    const anchors: TrackCoordinate[] = events.flatMap((event) => {
      if (
        !hasValidCoordinates(event) ||
        !["inicio", "chegada_unidade", "saida_unidade", "finalizacao"].includes(event.type)
      ) {
        return [];
      }
      const pointIndex = route.points.findIndex((point) => point.id === event.pointId);
      const marker =
        event.type === "inicio"
          ? "start"
          : event.type === "finalizacao"
            ? "finish"
            : event.type === "chegada_unidade"
              ? "stop"
              : undefined;
      const label =
        marker === "start"
          ? "I"
          : marker === "finish"
            ? "F"
            : marker === "stop"
              ? String(pointIndex >= 0 ? pointIndex + 1 : "P")
              : undefined;
      return [
        {
          lat: event.coords.lat,
          lng: event.coords.lng,
          at: event.createdAt,
          accuracy: event.coords.acc,
          marker,
          label,
        },
      ];
    });
    return [...locationsForTrace, ...anchors].sort((a, b) => a.at.localeCompare(b.at));
  }, [events, route.points, validLocations]);

  const map = useMemo(() => fitMap(trace), [trace]);
  const distanceMeters = useMemo(() => {
    let total = 0;
    for (let index = 1; index < trace.length; index += 1) {
      const previous = trace[index - 1]!;
      const current = trace[index]!;
      const elapsedSeconds = (Date.parse(current.at) - Date.parse(previous.at)) / 1000;
      if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) continue;
      const segment = distanceInMeters(previous, current);
      if (segment < 5 || segment / elapsedSeconds > 40) continue;
      total += segment;
    }
    return total;
  }, [trace]);

  const visits = useMemo(
    () =>
      route.points.flatMap((point) => {
        const arrival = events.find(
          (event) => event.type === "chegada_unidade" && event.pointId === point.id,
        );
        const departure = events.find(
          (event) => event.type === "saida_unidade" && event.pointId === point.id,
        );
        if (!arrival || !departure) return [];
        const elapsed = Date.parse(departure.createdAt) - Date.parse(arrival.createdAt);
        return elapsed >= 0 ? [{ point, arrival, departure, elapsed }] : [];
      }),
    [events, route.points],
  );

  const visitTotalMs = visits.reduce((sum, visit) => sum + visit.elapsed, 0);
  const averageVisitMs = visits.length ? visitTotalMs / visits.length : null;
  const longestVisit = visits.reduce<(typeof visits)[number] | null>(
    (longest, visit) => (!longest || visit.elapsed > longest.elapsed ? visit : longest),
    null,
  );
  const deviationCount = events.filter((event) => {
    if (!hasValidCoordinates(event) || !["chegada_unidade", "saida_unidade"].includes(event.type)) {
      return false;
    }
    const point = route.points.find((item) => item.id === event.pointId);
    return (
      point?.lat != null &&
      point.lng != null &&
      distanceInMeters(event.coords, { lat: point.lat, lng: point.lng }) > 50
    );
  }).length;
  const accuracyPercent = locationsWithAccuracy.length
    ? Math.round((accurateLocations.length / locationsWithAccuracy.length) * 100)
    : 0;

  if (route.status !== "finalizada") return null;

  return (
    <section className="mt-8 border-t pt-6">
      <h2 className="text-lg font-bold">Trajeto GPS e indicadores da execução</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        O painel monta o mapa com as posições enviadas pelo APK. A linha é uma estimativa GNSS e não
        representa uma confirmação exata de cada rua.
      </p>

      {trackLoading ? (
        <div className="mt-4 rounded-lg border p-4 text-sm text-muted-foreground">
          Carregando posições GPS da rota…
        </div>
      ) : trackError ? (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
        >
          {trackError}
        </div>
      ) : durationMs == null || !Number.isFinite(durationMs) || durationMs < 0 ? (
        <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-950">
          A visualização do percurso não foi gerada porque o sistema não conseguiu confirmar o tempo
          total da rota para verificar o limite de 8 horas.
        </div>
      ) : exceededLimit ? (
        <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-950">
          A visualização do percurso não foi gerada porque a execução durou{" "}
          {formatDuration(durationMs)} e ultrapassou o limite de 8 horas.
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Metric
              label="Duração total"
              value={formatDuration(durationMs)}
              detail="Inclui o tempo nas unidades"
            />
            <Metric
              label="Distância GNSS estimada"
              value={formatDistance(distanceMeters)}
              detail="Posições válidas, com saltos improváveis removidos"
            />
            <Metric
              label="Posições incluídas no mapa"
              value={`${validLocations.length} / ${localizationEvents.length}`}
              detail="Precisão até 100 m ou não informada"
            />
            <Metric
              label="Posições com precisão até 35 m"
              value={`${accuracyPercent}%`}
              detail={`${accurateLocations.length} de ${locationsWithAccuracy.length} posições com precisão informada`}
            />
            <Metric
              label="Unidades concluídas"
              value={`${visits.length} / ${route.points.length}`}
              detail={`Permanência média: ${formatDuration(averageVisitMs)}`}
            />
            <Metric
              label="Marcações a mais de 50 m"
              value={String(deviationCount)}
              detail={
                longestVisit
                  ? `Maior permanência: ${longestVisit.point.name} · ${formatDuration(longestVisit.elapsed)}`
                  : "Sem permanências completas para calcular"
              }
            />
          </div>

          {map ? (
            <div className="relative mt-4 overflow-hidden rounded-xl border bg-muted">
              <svg
                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                className="block aspect-video w-full"
                role="img"
                aria-label={`Traçado GPS da rota ${route.code} sobre o mapa de ruas`}
              >
                <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="#edf2f4" />
                {map.tiles.map((tile) => (
                  <image
                    key={tile.key}
                    href={`https://tile.openstreetmap.org/${map.zoom}/${tile.x}/${tile.y}.png`}
                    x={tile.left}
                    y={tile.top}
                    width={TILE_SIZE}
                    height={TILE_SIZE}
                  />
                ))}
                {map.plotted.length > 1 && (
                  <polyline
                    points={map.plotted.map((point) => `${point.x},${point.y}`).join(" ")}
                    fill="none"
                    stroke="#117c68"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.9"
                  />
                )}
                {map.plotted
                  .filter((point) => point.marker)
                  .map((point, index) => (
                    <Marker key={`${point.at}-${point.label}-${index}`} point={point} />
                  ))}
              </svg>
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="absolute bottom-1 right-1 rounded bg-background/90 px-1.5 py-0.5 text-[10px] text-foreground underline"
              >
                © OpenStreetMap contributors
              </a>
            </div>
          ) : (
            <div className="mt-4 rounded-lg border p-5 text-sm text-muted-foreground">
              Não há coordenadas GPS válidas suficientes para desenhar o percurso.
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span>
              <strong className="text-emerald-700">I</strong> Início
            </span>
            <span>
              <strong className="text-amber-700">Números</strong> Chegadas às unidades
            </span>
            <span>
              <strong className="text-red-700">F</strong> Finalização
            </span>
          </div>

          {visits.length > 0 && (
            <div className="mt-6 overflow-x-auto">
              <h3 className="mb-2 font-semibold">Tempo registrado em cada unidade</h3>
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 pr-4">Unidade</th>
                    <th className="py-2 pr-4">Chegada</th>
                    <th className="py-2 pr-4">Saída</th>
                    <th className="py-2">Permanência</th>
                  </tr>
                </thead>
                <tbody>
                  {visits.map((visit) => (
                    <tr key={visit.point.id} className="border-b">
                      <td className="py-2 pr-4 font-medium">{visit.point.name}</td>
                      <td className="py-2 pr-4">{formatTime(visit.arrival.createdAt)}</td>
                      <td className="py-2 pr-4">{formatTime(visit.departure.createdAt)}</td>
                      <td className="py-2">{formatDuration(visit.elapsed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            A distância é aproximada e pode variar com a precisão do aparelho. O sistema não ajusta
            automaticamente o traçado para a rua mais próxima; use os indicadores e as marcações de
            visita como apoio à análise.
          </p>
        </>
      )}
    </section>
  );
}
