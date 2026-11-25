import { useId, useMemo, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Check, Search } from "lucide-react";
import { inputCls } from "@/components/admin-ui";

export type SearchableUnit = {
  id: string;
  name: string;
  address: string;
  active?: boolean;
};

/** Busca por nome e endereço, sem diferenciar acentos ou letras maiúsculas. */
export function normalizeUnitSearch(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function matchesUnitQuery(unit: SearchableUnit, text: string) {
  const term = normalizeUnitSearch(text);
  return (
    !term ||
    normalizeUnitSearch(unit.name).includes(term) ||
    normalizeUnitSearch(unit.address).includes(term)
  );
}

/** Prioriza nomes que começam com a busca, depois nomes e endereços que a contêm. */
export function findUnitSuggestions(units: readonly SearchableUnit[], text: string, limit = 8) {
  const term = normalizeUnitSearch(text);
  const matches = units
    .filter((unit) => matchesUnitQuery(unit, term))
    .map((unit) => {
      const name = normalizeUnitSearch(unit.name);
      const rank = !term || name.startsWith(term) ? 0 : name.includes(term) ? 1 : 2;
      return { unit, rank };
    })
    .sort((a, b) => a.rank - b.rank || a.unit.name.localeCompare(b.unit.name, "pt-BR"));
  return matches.slice(0, limit).map((match) => match.unit);
}

type UnitSearchInputProps = {
  id: string;
  units: readonly SearchableUnit[];
  value: string;
  onValueChange: (text: string) => void;
  onSelect: (unit: SearchableUnit) => void;
  placeholder?: string;
  ariaLabel?: string;
  selectedUnitId?: string | undefined;
  selectOnFocus?: boolean;
};

export function UnitSearchInput({
  id,
  units,
  value,
  onValueChange,
  onSelect,
  placeholder = "Digite o nome ou endereço da unidade",
  ariaLabel,
  selectedUnitId,
  selectOnFocus = false,
}: UnitSearchInputProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const suggestions = useMemo(() => findUnitSuggestions(units, value), [units, value]);
  const highlightedOption = suggestions[highlighted] ?? suggestions[0];

  function choose(unit: SearchableUnit) {
    onSelect(unit);
    setHighlighted(0);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="relative min-w-0">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              id={id}
              type="text"
              autoComplete="off"
              role="combobox"
              aria-label={ariaLabel}
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={listId}
              aria-activedescendant={
                open && highlightedOption ? `${listId}-${highlightedOption.id}` : undefined
              }
              value={value}
              className={inputCls + " !border-2 !border-black pl-9 focus-visible:!ring-black/30"}
              placeholder={placeholder}
              onFocus={(event) => {
                if (selectOnFocus && value) event.currentTarget.select();
                setHighlighted(0);
                setOpen(true);
              }}
              onChange={(event) => {
                onValueChange(event.target.value);
                setHighlighted(0);
                setOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setOpen(false);
                  return;
                }
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setOpen(true);
                  setHighlighted((current) =>
                    Math.min(current + 1, suggestions.length - 1 < 0 ? 0 : suggestions.length - 1),
                  );
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setOpen(true);
                  setHighlighted((current) => Math.max(0, current - 1));
                }
                if (event.key === "Enter" && open && highlightedOption) {
                  event.preventDefault();
                  choose(highlightedOption);
                }
              }}
            />
          </div>
        </div>
      </PopoverAnchor>
      {open && (
        <PopoverContent
          align="start"
          side="bottom"
          sideOffset={4}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          className="z-[90] w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-2rem)] !rounded-lg !border-2 !border-black !bg-popover !p-1 shadow-lg"
        >
          <ul
            id={listId}
            role="listbox"
            aria-label="Sugestões de unidades"
            className="max-h-64 overflow-y-auto"
          >
            {suggestions.length === 0 ? (
              <li className="px-3 py-3 text-sm text-muted-foreground">
                Nenhuma unidade encontrada.
              </li>
            ) : (
              suggestions.map((unit, index) => (
                <li
                  key={unit.id}
                  id={`${listId}-${unit.id}`}
                  role="option"
                  aria-selected={selectedUnitId === unit.id}
                  className={"rounded-md " + (highlighted === index ? "bg-accent" : "")}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    className="flex w-full items-start justify-between gap-2 rounded-md px-3 py-2 text-left hover:bg-accent"
                    onMouseEnter={() => setHighlighted(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(unit)}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-foreground">
                        {unit.name}
                      </span>
                      <span className="block break-words text-xs text-muted-foreground">
                        {unit.address}
                      </span>
                    </span>
                    {selectedUnitId === unit.id && (
                      <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
        </PopoverContent>
      )}
    </Popover>
  );
}

/** Edita somente a busca em texto; salva sempre o ID real da unidade selecionada. */
export function UnitPicker({
  id,
  units,
  selectedId,
  onSelect,
}: {
  id: string;
  units: readonly SearchableUnit[];
  selectedId: string;
  onSelect: (unitId: string) => void;
}) {
  const [typedValue, setTypedValue] = useState<string | null>(null);
  const selected = units.find((unit) => unit.id === selectedId);
  const available = useMemo(
    () => units.filter((unit) => unit.active !== false || unit.id === selectedId),
    [units, selectedId],
  );
  return (
    <div className="space-y-1">
      <UnitSearchInput
        id={id}
        units={available}
        value={typedValue ?? selected?.name ?? ""}
        selectedUnitId={selectedId}
        selectOnFocus
        placeholder="Buscar unidade por nome ou endereço"
        onValueChange={(text) => {
          setTypedValue(text);
          if (selectedId) onSelect("");
        }}
        onSelect={(unit) => {
          setTypedValue(null);
          onSelect(unit.id);
        }}
      />
      {selected && typedValue === null && (
        <p className="text-xs text-muted-foreground">{selected.address}</p>
      )}
    </div>
  );
}
