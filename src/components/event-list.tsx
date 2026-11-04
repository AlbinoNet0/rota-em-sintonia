import { Flag, LogIn, LogOut, MapPin, MapPinCheck, MessageSquareWarning, PlayCircle, type LucideIcon } from "lucide-react";
import { EmptyState, SyncPill } from "@/components/status";
import { fmtDateTime, type EventType, type OpEvent, type Point } from "@/lib/store";

export const eventLabels: Record<EventType, string> = { inicio: "Início de execução", marcador: "Marcador de passagem", chegada_unidade: "Chegada à unidade", saida_unidade: "Saída da unidade", ocorrencia: "Ocorrência", localizacao: "Localização", finalizacao: "Finalização" };
const icons: Record<EventType, LucideIcon> = { inicio: PlayCircle, marcador: MapPinCheck, chegada_unidade: LogIn, saida_unidade: LogOut, ocorrencia: MessageSquareWarning, localizacao: MapPin, finalizacao: Flag };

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
        {event.coords && <div className="text-sm text-muted-foreground"><p>{event.coords.lat.toFixed(5)}, {event.coords.lng.toFixed(5)}{event.coords.acc > 0 ? ` · precisão informada pelo aparelho ±${event.coords.acc} m` : " · precisão não informada"}</p><a className="text-primary underline underline-offset-2" href={`https://www.google.com/maps?q=${event.coords.lat},${event.coords.lng}`} target="_blank" rel="noreferrer">Abrir localização no mapa</a></div>}
        <p className="text-xs text-muted-foreground">{fmtDateTime(event.createdAt)}</p>
        <div className="overflow-x-auto pb-1"><SyncPill s={event.sync} /></div>
      </div>
    </li>;
  })}</ol>;
}