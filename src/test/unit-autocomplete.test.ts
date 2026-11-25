import { describe, expect, it } from "vitest";
import { findUnitSuggestions, matchesUnitQuery } from "@/components/unit-autocomplete";

const units = [
  { id: "u1", name: "São José", address: "Rua das Flores" },
  { id: "u2", name: "Santa Luzia", address: "Av. Guajajaras" },
  { id: "u3", name: "Vila São José", address: "Rua dos Pássaros" },
  { id: "u4", name: "Centro de Distribuição", address: "Bairro São José" },
];

describe("Busca de unidades", () => {
  it("sugere por nome ignorando acentos e caixa", () => {
    expect(findUnitSuggestions(units, "sao jose").map((unit) => unit.id)).toEqual([
      "u1",
      "u3",
      "u4",
    ]);
    expect(matchesUnitQuery({ id: "u1", name: "São José", address: "Rua das Flores" }, "SAO")).toBe(
      true,
    );
  });

  it("sugere também pelo endereço", () => {
    expect(findUnitSuggestions(units, "guajajaras").map((unit) => unit.id)).toEqual(["u2"]);
    expect(findUnitSuggestions(units, "bairro").map((unit) => unit.id)).toEqual(["u4"]);
  });

  it("limita sugestões sem alterar os identificadores", () => {
    expect(findUnitSuggestions(units, "", 2)).toHaveLength(2);
    expect(findUnitSuggestions(units, "inexistente")).toHaveLength(0);
    expect(findUnitSuggestions(units, "São José")[0]?.id).toBe("u1");
  });
});
