import { describe, expect, it } from "vitest";
import { validCoordinates } from "@/lib/google-map-values";

describe("Localização de unidades no mapa", () => {
  it("valida e arredonda coordenadas da pesquisa", () => {
    expect(validCoordinates({ lat: -2.5495623456, lng: -44.2813491234 })).toEqual({
      lat: -2.5495623,
      lng: -44.2813491,
    });
  });

  it("aceita uma instância google.maps.LatLng", () => {
    expect(validCoordinates({ lat: () => -2.55, lng: () => -44.29 })).toEqual({
      lat: -2.55,
      lng: -44.29,
    });
  });

  it("rejeita pontos inválidos ou incompletos", () => {
    expect(validCoordinates(undefined)).toBeNull();
    expect(validCoordinates({ lat: "2", lng: "-44" })).toBeNull();
    expect(validCoordinates({ lat: 91, lng: -44 })).toBeNull();
    expect(validCoordinates({ lat: -2, lng: -181 })).toBeNull();
    expect(validCoordinates({ lat: Number.NaN, lng: -44 })).toBeNull();
  });
});
