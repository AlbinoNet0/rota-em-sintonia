import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputCls } from "@/components/admin-ui";
import { newPointId, type Point } from "@/lib/store";

export function PointEditor({ points, onChange }: { points: Point[]; onChange: (points: Point[]) => void }) {
  function move(index: number, direction: number) {
    const next = [...points];
    const current = next[index];
    const other = next[index + direction];
    if (!current || !other) return;
    next[index] = other;
    next[index + direction] = current;
    onChange(next);
  }
  return <div className="space-y-3">
    <ol className="space-y-3">{points.map((point, index) => <li key={point.id} className="flex items-start gap-2 border-b pb-3">
      <span className="mt-2 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary-strong">{index + 1}</span>
      <div className="min-w-0 flex-1 space-y-2">
        <input aria-label={`Nome do ponto ${index + 1}`} placeholder="Unidade ou ponto operacional" className={inputCls} value={point.name} onChange={(e) => onChange(points.map((item) => item.id === point.id ? { ...item, name: e.target.value } : item))} />
        <input aria-label={`Endereço do ponto ${index + 1}`} placeholder="Endereço" className={inputCls} value={point.address} onChange={(e) => onChange(points.map((item) => item.id === point.id ? { ...item, address: e.target.value } : item))} />
      </div>
      <div className="flex flex-col">
        <Button type="button" variant="ghost" size="icon" title="Mover para cima" aria-label={`Mover ponto ${index + 1} para cima`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" title="Mover para baixo" aria-label={`Mover ponto ${index + 1} para baixo`} disabled={index === points.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" title="Remover ponto" aria-label={`Remover ponto ${index + 1}`} onClick={() => onChange(points.filter((item) => item.id !== point.id))}><Trash2 className="h-4 w-4" /></Button>
      </div>
    </li>)}</ol>
    <Button type="button" variant="outline" onClick={() => onChange([...points, { id: newPointId(), name: "", address: "" }])}><Plus className="h-4 w-4" />Adicionar ponto</Button>
  </div>;
}