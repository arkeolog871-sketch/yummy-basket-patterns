import { useMemo, useState } from "react";
import { ArrowDownUp, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BUSINESS_SORTS,
  BUSINESS_STATUS_FILTERS,
  DEFAULT_BUSINESS_LIST,
  activeFilterCount,
  businessFilterOptions,
  statusCounts,
  type BusinessListState,
  type BusinessSort,
  type FilterOption,
  type ListedBusiness,
} from "@/lib/founder-business-list";

const SELECT_CLASS =
  "h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base sm:text-sm";

function FilterSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0 space-y-1">
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${SELECT_CLASS} ${value ? "border-primary" : ""}`}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label} ({option.count})
          </option>
        ))}
      </select>
    </label>
  );
}

/** İşletmeler listesinin arama, süzme ve sıralama çubuğu. */
export function BusinessListFilters({
  businesses,
  state,
  onChange,
  resultCount,
  sectorLabel,
  showUsageSorts,
  pickerOnly = false,
}: {
  businesses: ListedBusiness[];
  state: BusinessListState;
  onChange: (next: BusinessListState) => void;
  resultCount: number;
  sectorLabel: (slug: string) => string;
  /** Kullanım sayıları yalnız kurucuya açıktır. */
  showUsageSorts: boolean;
  /** Yalnız arama ve il/ilçe/kategori: sıralama ve durum düğmeleri çizilmez. */
  pickerOnly?: boolean;
}) {
  const filterCount = activeFilterCount(state);
  const [open, setOpen] = useState(filterCount > 0);
  const options = useMemo(
    () => businessFilterOptions(businesses, state, sectorLabel),
    [businesses, state, sectorLabel],
  );
  const counts = useMemo(() => statusCounts(businesses, state), [businesses, state]);
  const set = (patch: Partial<BusinessListState>) => onChange({ ...state, ...patch });
  const labelOf = (list: FilterOption[], value: string) =>
    list.find((option) => option.value === value)?.label ?? value;

  const chips = [
    state.city && {
      key: "city",
      label: labelOf(options.cities, state.city),
      clear: { city: "", district: "" },
    },
    state.district && {
      key: "district",
      label: labelOf(options.districts, state.district),
      clear: { district: "" },
    },
    state.sector && {
      key: "sector",
      label: labelOf(options.sectors, state.sector),
      clear: { sector: "", category: "" },
    },
    state.category && {
      key: "category",
      label: labelOf(options.categories, state.category),
      clear: { category: "" },
    },
  ].filter((chip) => Boolean(chip)) as {
    key: string;
    label: string;
    clear: Partial<BusinessListState>;
  }[];
  const narrowed = filterCount > 0 || state.status !== "hepsi" || state.search.trim() !== "";

  return (
    <div className="space-y-3" data-testid="business-list-filters">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="İşletme ara: ad, tür, ilçe, telefon"
          aria-label="İşletme ara"
          value={state.search}
          onChange={(event) => set({ search: event.target.value })}
          className="h-11 px-9"
        />
        {state.search ? (
          <button
            type="button"
            aria-label="Aramayı temizle"
            onClick={() => set({ search: "" })}
            className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center text-muted-foreground"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xl"
          aria-expanded={open}
          aria-controls="business-filter-fields"
          onClick={() => setOpen((current) => !current)}
        >
          <SlidersHorizontal className="size-4" /> Filtrele
          {filterCount > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
              {filterCount}
            </span>
          ) : null}
        </Button>
        {pickerOnly ? null : (
          <div className="relative min-w-0">
            <ArrowDownUp className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
            <select
              aria-label="Sıralama"
              value={state.sort}
              onChange={(event) => set({ sort: event.target.value as BusinessSort })}
              className={`${SELECT_CLASS} truncate pl-9 ${state.sort === "vitrin" ? "" : "border-primary"}`}
            >
              {BUSINESS_SORTS.filter((sort) => showUsageSorts || !sort.usage).map((sort) => (
                <option key={sort.id} value={sort.id}>
                  {sort.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {open ? (
        <div
          id="business-filter-fields"
          className={`grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-3 ${pickerOnly ? "" : "lg:grid-cols-4"}`}
        >
          <FilterSelect
            label="İl"
            allLabel="Tüm iller"
            value={state.city}
            options={options.cities}
            onChange={(city) => set({ city, district: "" })}
          />
          <FilterSelect
            label="İlçe"
            allLabel="Tüm ilçeler"
            value={state.district}
            options={options.districts}
            onChange={(district) => set({ district })}
          />
          <FilterSelect
            label="Kategori"
            allLabel="Tüm kategoriler"
            value={state.sector}
            options={options.sectors}
            onChange={(sector) => set({ sector, category: "" })}
          />
          <FilterSelect
            label="Alt tür"
            allLabel="Tüm türler"
            value={state.category}
            options={options.categories}
            onChange={(category) => set({ category })}
          />
        </div>
      ) : null}

      {pickerOnly ? null : (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Duruma göre süz">
          {BUSINESS_STATUS_FILTERS.map((status) => {
            const active = state.status === status.id;
            return (
              <button
                key={status.id}
                type="button"
                aria-pressed={active}
                onClick={() => set({ status: status.id })}
                className={`min-h-9 rounded-full border px-3 text-sm transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:bg-muted/40"
                }`}
              >
                {status.label} <span className="tabular-nums">{counts[status.id]}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground" role="status">
          <span className="font-semibold tabular-nums text-foreground">{resultCount}</span> işletme
          {narrowed ? ` (toplam ${businesses.length})` : ""}
        </span>
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            aria-label={`${chip.label} filtresini kaldır`}
            onClick={() => set(chip.clear)}
            className="flex min-h-8 items-center gap-1 rounded-full bg-secondary px-3 text-secondary-foreground"
          >
            {chip.label} <X className="size-3.5" />
          </button>
        ))}
        {narrowed ? (
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_BUSINESS_LIST, sort: state.sort })}
            className="min-h-8 px-1 font-medium text-primary underline underline-offset-4"
          >
            Temizle
          </button>
        ) : null}
      </div>
    </div>
  );
}
