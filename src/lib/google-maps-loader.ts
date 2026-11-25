/**
 * Carrega a API JavaScript do Google somente no cadastro/edição de unidades.
 * VITE_ é uma chave pública de navegador: restrinja por domínio e por API no Google Cloud.
 */
type MapsNamespace = { importLibrary: (name: string) => Promise<unknown> };
type BrowserMaps = Window & {
  google?: { maps?: MapsNamespace };
  __rotaEmSintoniaGoogleMapsReady?: () => void;
};
let pending: Promise<MapsNamespace> | null = null;

export function loadGoogleMaps(apiKey: string): Promise<MapsNamespace> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Google Maps disponível apenas no navegador."));
  const browser = window as BrowserMaps;
  if (browser.google?.maps?.importLibrary) return Promise.resolve(browser.google.maps);
  if (pending) return pending;

  pending = new Promise<MapsNamespace>((resolve, reject) => {
    const script = document.createElement("script");
    const url = new URL("https://maps.googleapis.com/maps/api/js");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("v", "weekly");
    url.searchParams.set("loading", "async");
    url.searchParams.set("libraries", "places,marker");
    url.searchParams.set("callback", "__rotaEmSintoniaGoogleMapsReady");
    url.searchParams.set("language", "pt-BR");
    url.searchParams.set("region", "BR");

    const fail = () => {
      script.remove();
      delete browser.__rotaEmSintoniaGoogleMapsReady;
      pending = null;
      reject(new Error("Não foi possível carregar a API do Google Maps."));
    };

    browser.__rotaEmSintoniaGoogleMapsReady = () => {
      delete browser.__rotaEmSintoniaGoogleMapsReady;
      if (browser.google?.maps?.importLibrary) resolve(browser.google.maps);
      else fail();
    };
    script.async = true;
    script.defer = true;
    script.onerror = fail;
    script.src = url.toString();
    document.head.appendChild(script);
  });

  return pending;
}
