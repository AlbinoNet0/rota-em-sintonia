import { useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { LocationMapPicker } from "@/components/location-map-picker";
import { loadGoogleMaps } from "@/lib/google-maps-loader";
import { validCoordinates, type Coordinates } from "@/lib/google-map-values";

const apiKey = (import.meta.env["VITE_GOOGLE_MAPS_API_KEY"] as string | undefined)?.trim() ?? "";
const mapId = (import.meta.env["VITE_GOOGLE_MAPS_MAP_ID"] as string | undefined)?.trim();
const initialCenter: Coordinates = { lat: -2.55, lng: -44.29 };

type GoogleMap = {
  setCenter: (position: Coordinates) => void;
  setZoom: (zoom: number) => void;
  addListener: (
    name: string,
    callback: (event: { latLng?: unknown }) => void,
  ) => { remove: () => void };
};
type AdvancedMarker = HTMLElement & {
  position?: unknown;
  map: GoogleMap | null;
};
type GooglePlace = {
  fetchFields: (options: { fields: string[] }) => Promise<void>;
  location?: unknown;
  formattedAddress?: string;
};
type PlaceAutocomplete = HTMLElement & {
  includedRegionCodes: string[];
  locationBias?: { radius: number; center: Coordinates };
  placeholder: string;
};
type PlaceSelect = Event & {
  placePrediction?: { toPlace: () => GooglePlace };
};
type Props = {
  lat?: number | undefined;
  lng?: number | undefined;
  address?: string;
  onSelect: (coordinates: Coordinates) => void;
  onPlaceSelect: (place: Coordinates & { address?: string }) => void;
};

/** A pesquisa do Google só é usada sobre um mapa Google; sem chave mantém o mapa manual existente. */
export function UnitLocationSearchMap({ lat, lng, address, onSelect, onPlaceSelect }: Props) {
  const mapNode = useRef<HTMLDivElement>(null);
  const searchNode = useRef<HTMLDivElement>(null);
  const markerRef = useRef<AdvancedMarker | null>(null);
  const onSelectRef = useRef(onSelect);
  const onPlaceSelectRef = useRef(onPlaceSelect);
  const coordinatesRef = useRef({ lat, lng });
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState("");

  onSelectRef.current = onSelect;
  onPlaceSelectRef.current = onPlaceSelect;
  coordinatesRef.current = { lat, lng };

  useEffect(() => {
    if (!apiKey) return;
    let cancelled = false;
    const listeners: Array<{ remove: () => void }> = [];
    let autocomplete: PlaceAutocomplete | null = null;
    let marker: AdvancedMarker | null = null;

    async function initialize() {
      try {
        const maps = await loadGoogleMaps(apiKey);
        const [mapsLibrary, markerLibrary, placesLibrary] = await Promise.all([
          maps.importLibrary("maps"),
          maps.importLibrary("marker"),
          maps.importLibrary("places"),
        ]);
        if (cancelled || !mapNode.current || !searchNode.current) return;

        const { Map } = mapsLibrary as {
          Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMap;
        };
        const { AdvancedMarkerElement } = markerLibrary as {
          AdvancedMarkerElement: new (options: Record<string, unknown>) => AdvancedMarker;
        };
        const { PlaceAutocompleteElement } = placesLibrary as {
          PlaceAutocompleteElement: new () => PlaceAutocomplete;
        };

        const selected = validCoordinates(coordinatesRef.current);
        const map = new Map(mapNode.current, {
          center: selected ?? initialCenter,
          zoom: selected ? 16 : 11,
          mapId: mapId || "DEMO_MAP_ID",
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          gestureHandling: "greedy",
        });

        marker = new AdvancedMarkerElement({
          map,
          position: selected ?? undefined,
          gmpDraggable: true,
          title: "Localização da unidade. Arraste para ajustar.",
        });
        markerRef.current = marker;
        const currentMarker = marker;
        const mark = (position: Coordinates) => {
          currentMarker.position = position;
          onSelectRef.current(position);
        };

        currentMarker.addEventListener("gmp-dragend", () => {
          const position = validCoordinates(currentMarker.position);
          if (position) onSelectRef.current(position);
        });
        listeners.push(
          map.addListener("click", (event) => {
            const position = validCoordinates(event.latLng);
            if (position) mark(position);
          }),
        );

        autocomplete = new PlaceAutocompleteElement();
        autocomplete.includedRegionCodes = ["br"];
        autocomplete.locationBias = { radius: 50000, center: selected ?? initialCenter };
        autocomplete.placeholder = "Digite o endereço ou nome do local";
        autocomplete.style.display = "block";
        autocomplete.style.width = "100%";
        autocomplete.setAttribute("aria-label", "Buscar endereço no Google Maps");
        autocomplete.addEventListener("gmp-select", async (event: Event) => {
          const prediction = (event as PlaceSelect).placePrediction;
          if (!prediction) return;
          try {
            const place = prediction.toPlace();
            await place.fetchFields({ fields: ["location", "formattedAddress"] });
            if (cancelled) return;
            const position = validCoordinates(place.location);
            if (!position) {
              setFailure(
                "O Google não informou coordenadas. Você pode selecionar o ponto manualmente.",
              );
              return;
            }
            setFailure("");
            map.setCenter(position);
            map.setZoom(17);
            currentMarker.position = position;
            onPlaceSelectRef.current({
              ...position,
              ...(place.formattedAddress ? { address: place.formattedAddress } : {}),
            });
          } catch {
            if (!cancelled)
              setFailure(
                "Não foi possível obter o endereço. Tente outra sugestão ou ajuste manualmente.",
              );
          }
        });
        searchNode.current.appendChild(autocomplete);
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled)
          setFailure("Falha ao carregar o Google Maps. O mapa manual continua disponível.");
      }
    }

    void initialize();
    return () => {
      cancelled = true;
      listeners.forEach((listener) => listener.remove());
      if (marker) marker.map = null;
      markerRef.current = null;
      if (autocomplete) autocomplete.remove();
    };
    // O mapa não é recriado ao digitar nos campos; os callbacks e coordenadas são atualizados via refs.
  }, []);

  useEffect(() => {
    if (!ready || !markerRef.current) return;
    markerRef.current.position = validCoordinates({ lat, lng }) ?? undefined;
  }, [lat, lng, ready]);

  if (!apiKey || (failure && !ready)) {
    return (
      <div className="space-y-2">
        <p role="status" className="text-xs text-muted-foreground">
          {apiKey
            ? failure
            : "Busca do Google Maps ainda não configurada. Você pode selecionar a localização manualmente."}
        </p>
        <LocationMapPicker lat={lat} lng={lng} onSelect={onSelect} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Search className="h-4 w-4" aria-hidden />
          Pesquisar endereço no Google Maps
        </label>
        <div ref={searchNode} className="min-h-11 rounded-lg border-2 border-black bg-card p-1" />
        {address && <p className="text-xs text-muted-foreground">Endereço cadastrado: {address}</p>}
      </div>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        Escolha uma sugestão para localizar o ponto. Depois arraste o marcador ou clique no mapa
        para corrigir.
      </p>
      <div
        ref={mapNode}
        className="h-80 w-full overflow-hidden rounded-lg border-2 border-black bg-muted"
        role="group"
        aria-label="Google Maps interativo: arraste o marcador ou clique para marcar a unidade"
      />
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      {!ready && (
        <p role="status" className="text-sm text-muted-foreground">
          Carregando Google Maps…
        </p>
      )}
    </div>
  );
}
