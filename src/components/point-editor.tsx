import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, MapPinned } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputCls } from "@/components/admin-ui";
import { LocationMapPicker } from "@/components/location-map-picker";
import { newPointId, type Point } from "@/lib/store";

export function PointEditor({
  points,
  onChange,
  locationsEnabled = true,
}: {
  points: Point[];
  onChange: (points: Point[]) => void;
  locationsEnabled?: boolean;
}) {
  const [mapPointId, setMapPointId] = useState<string | null>(null);
  function move(index: number, direction: number) {
    const next = [...points];
    const current = next[index];
    const other = next[index + direction];
    if (!current || !other) return;
    next[index] = other;
    next[index + direction] = current;
    onChange(next);
  }
  function updatePoint(id: string, updates: Partial<Point>) {
    onChange(points.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  }
  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {points.map((point, index) => (
          <li key={point.id} className="flex items-start gap-2 border-b pb-3">
            <span className="mt-2 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary-strong">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <input
                aria-label={`Nome do ponto ${index + 1}`}
                placeholder="Unidade ou ponto operacional"
                className={inputCls}
                value={point.name}
                onChange={(e) => updatePoint(point.id, { name: e.target.value })}
              />
              <input
                aria-label={`Endereço do ponto ${index + 1}`}
                placeholder="Endereço"
                className={inputCls}
                value={point.address}
                onChange={(e) => updatePoint(point.id, { address: e.target.value })}
              />
              {locationsEnabled && (
                <>
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                    <label className="space-y-1 text-xs font-medium">
                      Latitude
                      <input
                        aria-label={`Latitude do ponto ${index + 1}`}
                        type="number"
                        step="any"
                        min="-90"
                        max="90"
                        className={inputCls}
                        value={point.lat ?? ""}
                        onChange={(e) =>
                          updatePoint(point.id, {
                            lat: e.target.value === "" ? undefined : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium">
                      Longitude
                      <input
                        aria-label={`Longitude do ponto ${index + 1}`}
                        type="number"
                        step="any"
                        min="-180"
                        max="180"
                        className={inputCls}
                        value={point.lng ?? ""}
                        onChange={(e) =>
                          updatePoint(point.id, {
                            lng: e.target.value === "" ? undefined : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full sm:w-auto"
                      aria-expanded={mapPointId === point.id}
                      onClick={() => setMapPointId(mapPointId === point.id ? null : point.id)}
                    >
                      <MapPinned className="h-4 w-4" />
                      {mapPointId === point.id ? "Fechar mapa" : "Marcar no mapa"}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {point.lat != null && point.lng != null
                      ? `Ponto definido: ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`
                      : "Marque o local no mapa ou informe as coordenadas para habilitar a conferência de distância."}
                  </p>
                  {mapPointId === point.id && (
                    <LocationMapPicker
                      lat={point.lat}
                      lng={point.lng}
                      onSelect={({ lat, lng }) => updatePoint(point.id, { lat, lng })}
                    />
                  )}
                </>
              )}
            </div>
            <div className="flex flex-col">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Mover para cima"
                aria-label={`Mover ponto ${index + 1} para cima`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Mover para baixo"
                aria-label={`Mover ponto ${index + 1} para baixo`}
                disabled={index === points.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Remover ponto"
                aria-label={`Remover ponto ${index + 1}`}
                onClick={() => {
                  if (mapPointId === point.id) setMapPointId(null);
                  onChange(points.filter((item) => item.id !== point.id));
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </li>
        ))}
      </ol>
      <Button
        type="button"
        variant="outline"
        onClick={() => onChange([...points, { id: newPointId(), name: "", address: "" }])}
      >
        <Plus className="h-4 w-4" />
        Adicionar ponto
      </Button>
    </div>
  );
}
