import {
  CheckCircle2,
  CircleDashed,
  CloudUpload,
  HardDrive,
  AlertTriangle,
  PlayCircle,
  Flag,
  FileEdit,
  UserCheck,
  Circle,
  Wrench,
  Ban,
  Send,
  Inbox,
  XCircle,
  Clock,
} from "lucide-react";
import type { ChangeStatus, RouteStatus, SyncState, VehicleStatus } from "@/lib/store";
import type { ComponentType } from "react";

type Tone = "primary" | "accent" | "success" | "warning" | "danger" | "muted";
const toneCls: Record<Tone, string> = {
  primary: "bg-primary-soft text-primary-strong border-primary/30",
  accent: "bg-accent-soft text-accent-strong border-accent/30",
  success: "bg-success-soft text-success border-success/30",
  warning: "bg-warning-soft text-warning border-warning/40",
  danger: "bg-danger-soft text-danger border-danger/30",
  muted: "bg-muted text-muted-foreground border-border",
};

export function Pill({
  tone,
  icon: Icon,
  children,
}: {
  tone: Tone;
  icon: ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneCls[tone]}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {children}
    </span>
  );
}

export const syncLabel: Record<SyncState, string> = {
  local: "Registrado localmente",
  enviado: "Enviado · aguardando confirmação",
  confirmado: "Confirmado pelo ambiente central",
  falha: "Falha ou pendência",
};
export function SyncPill({ s }: { s: SyncState }) {
  const m = {
    local: ["warning", HardDrive],
    enviado: ["primary", CloudUpload],
    confirmado: ["success", CheckCircle2],
    falha: ["danger", AlertTriangle],
  } as const;
  return (
    <Pill tone={m[s][0]} icon={m[s][1]}>
      {syncLabel[s]}
    </Pill>
  );
}

export const routeLabel: Record<RouteStatus, string> = {
  rascunho: "Rascunho",
  disponivel: "Disponível",
  atribuida: "Atribuída",
  em_andamento: "Em andamento",
  finalizada: "Finalizada",
  incompleta: "Incompleta",
};
export function RoutePill({ s }: { s: RouteStatus }) {
  const m = {
    rascunho: ["muted", FileEdit],
    disponivel: ["muted", Circle],
    atribuida: ["accent", UserCheck],
    em_andamento: ["primary", PlayCircle],
    finalizada: ["success", Flag],
    incompleta: ["danger", AlertTriangle],
  } as const;
  return (
    <Pill tone={m[s][0]} icon={m[s][1]}>
      {routeLabel[s]}
    </Pill>
  );
}

export const vehicleLabel: Record<VehicleStatus, string> = {
  disponivel: "Disponível",
  em_uso: "Em uso",
  manutencao: "Manutenção",
  inativo: "Inativo",
};
export function VehiclePill({ s }: { s: VehicleStatus }) {
  const m = {
    disponivel: ["success", CheckCircle2],
    em_uso: ["primary", PlayCircle],
    manutencao: ["warning", Wrench],
    inativo: ["muted", Ban],
  } as const;
  return (
    <Pill tone={m[s][0]} icon={m[s][1]}>
      {vehicleLabel[s]}
    </Pill>
  );
}

export const changeLabel: Record<ChangeStatus, string> = {
  criada: "Solicitação criada",
  transmitida: "Transmitida ao dispositivo",
  recebida: "Recebida pelo dispositivo",
  aplicada: "Aplicada e confirmada pelo aplicativo",
  recusada: "Recusada pelo colaborador",
  expirada: "Não concluída / expirada",
};
export function ChangePill({ s }: { s: ChangeStatus }) {
  const m = {
    criada: ["muted", CircleDashed],
    transmitida: ["primary", Send],
    recebida: ["accent", Inbox],
    aplicada: ["success", CheckCircle2],
    recusada: ["danger", XCircle],
    expirada: ["danger", Clock],
  } as const;
  return (
    <Pill tone={m[s][0]} icon={m[s][1]}>
      {changeLabel[s]}
    </Pill>
  );
}

export function DemoTag({ children = "Aviso" }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-accent/50 bg-accent-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent-strong">
      {children}
    </span>
  );
}

export function PendingDecision({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 rounded-lg border border-dashed border-warning/50 bg-warning-soft p-3 text-sm text-foreground">
      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
      <div>
        <strong className="font-semibold">Pendente de validação: </strong>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ title, text }: { title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-surface-2 px-6 py-10 text-center">
      <Inbox className="h-8 w-8 text-muted-foreground" aria-hidden />
      <p className="mt-2 font-semibold">{title}</p>
      {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
    </div>
  );
}
