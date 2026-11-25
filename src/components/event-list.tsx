import {
  Flag,
  LogIn,
  LogOut,
  MapPin,
  MapPinCheck,
  MessageSquareWarning,
  PlayCircle,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { EmptyState, SyncPill } from "@/components/status";
import { fmtDateTime, type EventType, type OpEvent, type Point } from "@/lib/store";

export const eventLabels: Record<EventType, string> = {
  inicio: "Início de execução",
  marcador: "Marcador de passagem",
  chegada_unidade: "Chegada à unidade",
  saida_unidade: "Saída da unidade",
  ocorrencia: "Ocorrência",
  localizacao: "Localização",
  finalizacao: "Finalização",
};
const icons: Record<EventType, LucideIcon> = {
  inicio: PlayCircle,
  marcador: MapPinCheck,
  chegada_unidade: LogIn,
  saida_unidade: LogOut,
  ocorrencia: MessageSquareWarning,
  localizacao: MapPin,
  finalizacao: Flag,
};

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

function formatDistance(meters: number) {
  return meters >= 10000 ? `${(meters / 1000).toFixed(0)} km` : `${(meters / 1000).toFixed(1)} km`;
}

export function EventList({ events, points }: { events: OpEvent[]; points: Point[] }) {
  if (!events.length) return <EmptyState title="Nenhum registro disponível" />;
  return (
    <ol className="divide-y">
      {[...events]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((event) => {
          const Icon = icons[event.type];
          const point = points.find((item) => item.id === event.pointId);
          const expectedCoords =
            point?.lat != null && point.lng != null ? { lat: point.lat, lng: point.lng } : null;
          const distance =
            event.coords && expectedCoords ? distanceInMeters(event.coords, expectedCoords) : null;
          const farFromExpected =
            (event.type === "chegada_unidade" || event.type === "saida_unidade") &&
            distance != null &&
            distance > 50;
          return (
            <li key={event.id} className="flex gap-3 py-4">
              <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-primary">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold">
                  {eventLabels[event.type]}
                  {point ? ` · ${point.name}` : ""}
                </p>
                {event.note && (
                  <p className="break-words text-sm">
                    {event.category} · {event.note}
                  </p>
                )}
                {event.coords && (
                  <div className="text-sm text-muted-foreground">
                    <p>
                      {event.coords.lat.toFixed(5)}, {event.coords.lng.toFixed(5)}
                      {event.coords.acc > 0
                        ? ` · precisão informada pelo aparelho ±${event.coords.acc} m`
                        : " · precisão não informada"}
                    </p>
                    <a
                      className="text-primary underline underline-offset-2"
                      href={`https://www.google.com/maps?q=${event.coords.lat},${event.coords.lng}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir localização no mapa
                    </a>
                  </div>
                )}
                {farFromExpected && distance != null && (
                  <p
                    role="alert"
                    className="mt-2 flex items-center gap-2 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger"
                  >
                    <TriangleAlert className="h-4 w-4 shrink-0" />
                    Alerta: marcação a {formatDistance(distance)} do ponto previsto (limite: 50 m).
                  </p>
                )}
                <p className="text-xs text-muted-foreground">{fmtDateTime(event.createdAt)}</p>
                <div className="overflow-x-auto pb-1">
                  <SyncPill s={event.sync} />
                </div>
              </div>
            </li>
          );
        })}
    </ol>
  );
}
