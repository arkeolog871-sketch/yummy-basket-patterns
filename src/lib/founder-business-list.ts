/**
 * Yönetici paneli → İşletmeler: arama, süzme ve sıralama (saf mantık).
 *
 * Sahibin isteği (30 Aralık 2026): 300'den fazla işletme arasında il, ilçe ve
 * kategoriye göre bulup hemen işlem yapabilmek; en yeni, en eski ve en çok
 * kullanılana göre dizebilmek.
 */
import { displayRegionName, foldRegionName } from "./application-region";

/** Üye olmayan rehber kayıtlarının kategori yazımı: "Üye değil · Kafe". */
const GUIDE_PREFIX = "Üye değil · ";

export type ListedBusiness = {
  id: string;
  name: string;
  slug: string;
  category: string;
  sector?: string | null;
  city?: string | null;
  district?: string | null;
  contact_phone?: string | null;
  is_active: boolean;
  is_featured?: boolean | null;
  created_at?: string | null;
};

export type BusinessStatusFilter = "hepsi" | "yayinda" | "gizli" | "one-cikan" | "uye" | "rehber";

export const BUSINESS_STATUS_FILTERS: { id: BusinessStatusFilter; label: string }[] = [
  { id: "hepsi", label: "Tümü" },
  { id: "yayinda", label: "Yayında" },
  { id: "gizli", label: "Gizli" },
  { id: "one-cikan", label: "Öne çıkan" },
  { id: "uye", label: "Üye" },
  { id: "rehber", label: "Üye değil" },
];

export type BusinessSort =
  "vitrin" | "en-yeni" | "en-eski" | "en-cok-kullanilan" | "en-az-kullanilan" | "ada-gore";

export const BUSINESS_SORTS: { id: BusinessSort; label: string; usage?: true }[] = [
  { id: "vitrin", label: "Vitrin sırası (elle)" },
  { id: "en-yeni", label: "En son gelenler" },
  { id: "en-eski", label: "En önce gelenler" },
  { id: "en-cok-kullanilan", label: "En çok kullanılanlar", usage: true },
  { id: "en-az-kullanilan", label: "En az kullanılanlar", usage: true },
  { id: "ada-gore", label: "Ada göre (A-Z)" },
];

export type BusinessListState = {
  search: string;
  /** İl anahtarı (foldRegionName); boş: bütün iller. */
  city: string;
  /** "il|ilçe" anahtarı: aynı adlı ilçe birden çok ilde olabilir. */
  district: string;
  sector: string;
  category: string;
  status: BusinessStatusFilter;
  sort: BusinessSort;
};

export const DEFAULT_BUSINESS_LIST: BusinessListState = {
  search: "",
  city: "",
  district: "",
  sector: "",
  category: "",
  status: "hepsi",
  sort: "vitrin",
};

export type FilterOption = { value: string; label: string; count: number };

export type BusinessUsage = Record<string, number>;

export function isGuideListing(business: Pick<ListedBusiness, "category">): boolean {
  return business.category.startsWith(GUIDE_PREFIX);
}

/** Alt tür: rehber kaydıyla üye işletme aynı türde toplanır. */
export function businessSubtype(business: Pick<ListedBusiness, "category">): string {
  return (
    isGuideListing(business) ? business.category.slice(GUIDE_PREFIX.length) : business.category
  ).trim();
}

const districtKey = (business: ListedBusiness) =>
  `${foldRegionName(business.city)}|${foldRegionName(business.district)}`;

/**
 * Aramadaki her kelime ad, tür, adres adı, ilçe veya ilde geçmeli; Türkçe harf
 * farkı aranmaz ("cinar" → "Çınar"). Yalnız rakam yazılırsa telefona da bakılır.
 */
export function matchesBusinessSearch(business: ListedBusiness, term: string): boolean {
  const needle = foldRegionName(term);
  if (!needle) return true;
  const digits = term.replace(/[\s()+-]/g, "");
  if (/^\d{4,}$/.test(digits)) {
    const phone = (business.contact_phone ?? "").replace(/\D/g, "");
    if (phone.includes(digits.replace(/^(90|0)(?=\d)/, ""))) return true;
  }
  const haystack = foldRegionName(
    [business.name, business.category, business.slug, business.district, business.city]
      .filter(Boolean)
      .join(" "),
  );
  return needle.split(" ").every((word) => haystack.includes(word));
}

function matchesStatus(business: ListedBusiness, status: BusinessStatusFilter): boolean {
  switch (status) {
    case "yayinda":
      return business.is_active;
    case "gizli":
      return !business.is_active;
    case "one-cikan":
      return Boolean(business.is_featured);
    case "uye":
      return !isGuideListing(business);
    case "rehber":
      return isGuideListing(business);
    default:
      return true;
  }
}

export function filterBusinesses<T extends ListedBusiness>(
  businesses: T[],
  state: BusinessListState,
): T[] {
  return businesses.filter(
    (business) =>
      matchesStatus(business, state.status) &&
      (!state.city || foldRegionName(business.city) === state.city) &&
      (!state.district || districtKey(business) === state.district) &&
      (!state.sector || (business.sector ?? "") === state.sector) &&
      (!state.category || foldRegionName(businessSubtype(business)) === state.category) &&
      matchesBusinessSearch(business, state.search),
  );
}

const byName = (a: ListedBusiness, b: ListedBusiness) => a.name.localeCompare(b.name, "tr");

/** "vitrin" sunucunun döndürdüğü sırayı korur; eşitlikte ada göre dizilir. */
export function sortBusinesses<T extends ListedBusiness>(
  businesses: T[],
  sort: BusinessSort,
  usage: BusinessUsage = {},
): T[] {
  if (sort === "vitrin") return businesses;
  const time = (business: T) => Date.parse(business.created_at ?? "") || 0;
  const used = (business: T) => usage[business.id] ?? 0;
  const compare: Record<Exclude<BusinessSort, "vitrin">, (a: T, b: T) => number> = {
    "en-yeni": (a, b) => time(b) - time(a),
    "en-eski": (a, b) => time(a) - time(b),
    "en-cok-kullanilan": (a, b) => used(b) - used(a),
    "en-az-kullanilan": (a, b) => used(a) - used(b),
    "ada-gore": () => 0,
  };
  return [...businesses].sort((a, b) => compare[sort](a, b) || byName(a, b));
}

/** Arama dışında açık olan süzgeç sayısı ("Filtrele" düğmesindeki rakam). */
export function activeFilterCount(state: BusinessListState): number {
  return [state.city, state.district, state.sector, state.category].filter(Boolean).length;
}

/** Elle taşıma yalnız eksiksiz vitrin sırasında anlamlıdır. */
export function isFullShowcaseOrder(state: BusinessListState): boolean {
  return state.sort === "vitrin" && state.status === "hepsi" && activeFilterCount(state) === 0;
}

function countOptions<T>(
  rows: T[],
  read: (row: T) => { value: string; label: string } | null,
  selected: string,
  all: T[],
): FilterOption[] {
  const options = new Map<string, FilterOption>();
  for (const row of rows) {
    const entry = read(row);
    if (!entry) continue;
    const current = options.get(entry.value);
    if (current) current.count += 1;
    else options.set(entry.value, { ...entry, count: 1 });
  }
  // Seçili değer diğer süzgeçlerle boş kalsa da listede durur; yoksa kutu
  // "Tümü" gibi görünür ama süzmeye devam ederdi.
  if (selected && !options.has(selected)) {
    const entry = all.map(read).find((item) => item?.value === selected);
    options.set(selected, { value: selected, label: entry?.label ?? selected, count: 0 });
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "tr"));
}

/**
 * Açılır listelerin seçenekleri. Sayılar o an açık diğer süzgeçlere göredir:
 * "Kayapınar" seçiliyken "Market (3)" oradaki üç marketi söyler.
 */
export function businessFilterOptions(
  businesses: ListedBusiness[],
  state: BusinessListState,
  sectorLabel: (slug: string) => string,
) {
  const without = (patch: Partial<BusinessListState>) =>
    filterBusinesses(businesses, { ...state, ...patch });
  const manyCities = new Set(businesses.map((item) => foldRegionName(item.city))).size > 1;
  return {
    cities: countOptions(
      without({ city: "", district: "" }),
      (item) =>
        item.city?.trim()
          ? { value: foldRegionName(item.city), label: displayRegionName(item.city) }
          : null,
      state.city,
      businesses,
    ),
    districts: countOptions(
      without({ district: "" }),
      (item) => {
        if (!item.district?.trim()) return null;
        const name = displayRegionName(item.district);
        return {
          value: districtKey(item),
          label:
            manyCities && !state.city && item.city?.trim()
              ? `${name}, ${displayRegionName(item.city)}`
              : name,
        };
      },
      state.district,
      businesses,
    ),
    sectors: countOptions(
      without({ sector: "", category: "" }),
      (item) => (item.sector ? { value: item.sector, label: sectorLabel(item.sector) } : null),
      state.sector,
      businesses,
    ),
    categories: countOptions(
      without({ category: "" }),
      (item) => {
        const subtype = businessSubtype(item);
        return subtype ? { value: foldRegionName(subtype), label: subtype } : null;
      },
      state.category,
      businesses,
    ),
  };
}

export function statusCounts(
  businesses: ListedBusiness[],
  state: BusinessListState,
): Record<BusinessStatusFilter, number> {
  const rows = filterBusinesses(businesses, { ...state, status: "hepsi" });
  return Object.fromEntries(
    BUSINESS_STATUS_FILTERS.map(({ id }) => [
      id,
      rows.filter((row) => matchesStatus(row, id)).length,
    ]),
  ) as Record<BusinessStatusFilter, number>;
}
