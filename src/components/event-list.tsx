import { Flag, MapPin, MapPinCheck, MessageSquareWarning, PlayCircle } from "lucide-react";
import { EmptyState, SyncPill } from "@/components/status";
import { fmtDateTime, type OpEvent, type Point } from "@/lib/store";

export const eventLabels = { inicio: "Início de execução", marcador: "Marcador de passagem", ocorrencia: "Ocorrência", localizacao: "Localização simulada", finalizacao: "Finalização" };
const icons = { inicio: PlayCircle, marcador: MapPinCheck, ocorrencia: MessageSquareWarning, localizacao: MapPin, finalizacao: Flag };

export function EventList({ events, points }: { events: OpEvent[]; points: Point[] }) {
  if (!events.length) return <EmptyState title="Nenhum registro disponível" />;
  return <ol className="divide-y">{[...events].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((event) => {
    const Icon = icons[event.type];
    const point = points.find((item) => item.id === event.pointId);
    return <li key={event.id} className="flex gap-3 py-4">
      <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-primary"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{eventLabels[event.type]}{point ? ` · ${point.name}` : ""}</p>
        {event.note && <p className="break-words text-sm">{event.category} · {event.note}</p>}
        {event.coords && <p className="text-sm text-muted-foreground">{event.coords.lat.toFixed(5)}, {event.coords.lng.toFixed(5)} · precisão simulada {event.coords.acc} m</p>}
        <p className="text-xs text-muted-foreground">{fmtDateTime(event.createdAt)}</p>
        <div className="overflow-x-auto pb-1"><SyncPill s={event.sync} /></div>
      </div>
    </li>;
  })}</ol>;
}