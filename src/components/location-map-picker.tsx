import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { LocateFixed, Minus, Plus, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";

const TILE_SIZE = 256;
const INITIAL_CENTER = { lat: -15.78, lng: -47.93 };
let lastMapView = { center: INITIAL_CENTER, zoom: 4 };

type Coordinates = { lat: number; lng: number };
type WorldPoint = { x: number; y: number };
type Tile = { key: string; x: number; y: number; left: number; top: number };

function toWorld({ lat, lng }: Coordinates, zoom: number): WorldPoint {
  const scale = TILE_SIZE * 2 ** zoom;
  const safeLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sin = Math.sin((safeLat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function fromWorld({ x, y }: WorldPoint, zoom: number): Coordinates {
  const scale = TILE_SIZE * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const longitude = (x / scale) * 360 - 180;
  return {
    lat: (180 / Math.PI) * Math.atan(Math.sinh(n)),
    lng: ((((longitude + 180) % 360) + 360) % 360) - 180,
  };
}

export function LocationMapPicker({
  lat,
  lng,
  onSelect,
}: {
  lat?: number | undefined;
  lng?: number | undefined;
  onSelect: (coordinates: Coordinates) => void;
}) {
  const [center, setCenter] = useState<Coordinates>(() =>
    lat != null && lng != null ? { lat, lng } : lastMapView.center,
  );
  const [zoom, setZoom] = useState(lat != null && lng != null ? 15 : lastMapView.zoom);
  const [size, setSize] = useState({ width: 640, height: 300 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; x: number; y: number; world: WorldPoint } | null>(
    null,
  );
  const movedRef = useRef(false);

  useEffect(() => {
    lastMapView = { center, zoom };
  }, [center, zoom]);

  const centerWorld = toWorld(center, zoom);
  const tiles = useMemo<Tile[]>(() => {
    const firstX = Math.floor((centerWorld.x - size.width / 2) / TILE_SIZE) - 1;
    const lastX = Math.floor((centerWorld.x + size.width / 2) / TILE_SIZE) + 1;
    const firstY = Math.floor((centerWorld.y - size.height / 2) / TILE_SIZE) - 1;
    const lastY = Math.floor((centerWorld.y + size.height / 2) / TILE_SIZE) + 1;
    const count = 2 ** zoom;
    const result: Tile[] = [];
    for (let tileX = firstX; tileX <= lastX; tileX += 1) {
      for (let tileY = firstY; tileY <= lastY; tileY += 1) {
        if (tileY < 0 || tileY >= count) continue;
        const wrappedX = ((tileX % count) + count) % count;
        result.push({
          key: `${zoom}/${tileX}/${tileY}`,
          x: wrappedX,
          y: tileY,
          left: tileX * TILE_SIZE - centerWorld.x + size.width / 2,
          top: tileY * TILE_SIZE - centerWorld.y + size.height / 2,
        });
      }
    }
    return result;
  }, [centerWorld.x, centerWorld.y, size.width, size.height, zoom]);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setSize({
        width: Math.max(entry.contentRect.width, 300),
        height: Math.max(entry.contentRect.height, 220),
      });
    });
    observer.observe(node);
    setSize({ width: Math.max(node.clientWidth, 300), height: Math.max(node.clientHeight, 220) });
    return () => observer.disconnect();
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const node = viewportRef.current;
    if (!node) return;
    node.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      world: toWorld(center, zoom),
    };
    movedRef.current = false;
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) movedRef.current = true;
    if (movedRef.current)
      setCenter(fromWorld({ x: drag.world.x - dx, y: drag.world.y - dy }, zoom));
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      if (viewportRef.current?.hasPointerCapture(event.pointerId))
        viewportRef.current.releasePointerCapture(event.pointerId);
      dragRef.current = null;
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const point = fromWorld(
      {
        x: centerWorld.x + event.clientX - rect.left - size.width / 2,
        y: centerWorld.y + event.clientY - rect.top - size.height / 2,
      },
      zoom,
    );
    onSelect({ lat: Number(point.lat.toFixed(7)), lng: Number(point.lng.toFixed(7)) });
  };

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const nextZoom = Math.max(3, Math.min(18, zoom + (event.deltaY < 0 ? 1 : -1)));
      if (nextZoom === zoom) return;
      const rect = node.getBoundingClientRect();
      const offsetX = event.clientX - rect.left - size.width / 2;
      const offsetY = event.clientY - rect.top - size.height / 2;
      const pointAtCursor = fromWorld(
        { x: centerWorld.x + offsetX, y: centerWorld.y + offsetY },
        zoom,
      );
      const pointAtNewZoom = toWorld(pointAtCursor, nextZoom);
      setCenter(
        fromWorld({ x: pointAtNewZoom.x - offsetX, y: pointAtNewZoom.y - offsetY }, nextZoom),
      );
      setZoom(nextZoom);
    };
    node.addEventListener("wheel", handleWheel, { passive: false });
    return () => node.removeEventListener("wheel", handleWheel);
  }, [centerWorld.x, centerWorld.y, size.height, size.width, zoom]);

  const panBy = (dx: number, dy: number) => {
    setCenter(fromWorld({ x: centerWorld.x + dx, y: centerWorld.y + dy }, zoom));
  };

  const marker = lat != null && lng != null ? toWorld({ lat, lng }, zoom) : null;
  const markerLeft = marker ? marker.x - centerWorld.x + size.width / 2 : 0;
  const markerTop = marker ? marker.y - centerWorld.y + size.height / 2 : 0;

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Arraste o mapa para navegar, use a roda para aproximar e clique no endereço exato. O mapa
        abre sobre o Brasil; as setas também movem o mapa.
      </p>
      <div className="relative overflow-hidden rounded-lg border bg-muted">
        <div className="absolute left-2 top-2 z-10 flex gap-1 rounded-md bg-background/95 p-1 shadow">
          <Button
            type="button"
            size="icon"
            variant="outline"
            title="Aproximar"
            aria-label="Aproximar mapa"
            onClick={() => setZoom((value) => Math.min(18, value + 1))}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            title="Afastar"
            aria-label="Afastar mapa"
            onClick={() => setZoom((value) => Math.max(3, value - 1))}
          >
            <Minus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            title="Centralizar no ponto selecionado"
            aria-label="Centralizar no ponto selecionado"
            disabled={lat == null || lng == null}
            onClick={() => {
              if (lat != null && lng != null) {
                setCenter({ lat, lng });
                setZoom((value) => Math.max(15, value));
              }
            }}
          >
            <LocateFixed className="h-4 w-4" />
          </Button>
        </div>
        <div
          ref={viewportRef}
          className="relative h-72 w-full cursor-crosshair select-none touch-none overscroll-contain"
          aria-label="Mapa interativo: arraste para mover, use mais e menos para aproximar, clique para marcar o ponto"
          role="group"
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={handleClick}
          onKeyDown={(event) => {
            const step = TILE_SIZE * 0.3;
            if (event.key === "ArrowLeft") panBy(-step, 0);
            else if (event.key === "ArrowRight") panBy(step, 0);
            else if (event.key === "ArrowUp") panBy(0, -step);
            else if (event.key === "ArrowDown") panBy(0, step);
            else if (event.key === "+" || event.key === "=")
              setZoom((value) => Math.min(18, value + 1));
            else if (event.key === "-") setZoom((value) => Math.max(3, value - 1));
            else return;
            event.preventDefault();
          }}
        >
          {tiles.map((tile) => (
            <img
              key={tile.key}
              alt=""
              draggable={false}
              src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`}
              className="pointer-events-none absolute h-64 w-64 max-w-none"
              style={{ left: tile.left, top: tile.top }}
            />
          ))}
          {marker &&
            markerLeft >= -24 &&
            markerLeft <= size.width + 24 &&
            markerTop >= -36 &&
            markerTop <= size.height + 24 && (
              <MapPin
                aria-hidden
                className="pointer-events-none absolute z-[2] h-8 w-8 -translate-x-1/2 -translate-y-full fill-danger text-danger drop-shadow"
                style={{ left: markerLeft, top: markerTop }}
              />
            )}
        </div>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-1 right-1 z-10 rounded bg-background/90 px-1.5 py-0.5 text-[10px] text-foreground underline"
        >
          © OpenStreetMap contributors
        </a>
      </div>
    </div>
  );
}
