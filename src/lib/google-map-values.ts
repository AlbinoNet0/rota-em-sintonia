export type Coordinates = { lat: number; lng: number };

/** Aceita tanto objetos literais quanto instâncias google.maps.LatLng. */
export function validCoordinates(value: unknown): Coordinates | null {
  if (!value || typeof value !== "object") return null;
  const point = value as { lat?: unknown; lng?: unknown };
  const lat = typeof point.lat === "function" ? (point.lat as () => unknown)() : point.lat;
  const lng = typeof point.lng === "function" ? (point.lng as () => unknown)() : point.lng;
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  )
    return null;
  return { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) };
}
