import { isWithinHours, type BusinessHours } from "./hours";

/**
 * İşletme listesindeki tek dokunuşluk süzgeçler. Kartta yazanla aynı kurala
 * bakar: "Şu an açık" çalışma saatine (RestaurantCard ile aynı), "Sipariş
 * alır" vitrinde ürün olmasına ve yerinde hizmet olmamasına, "Adrese gelir"
 * işletmenin "iş yerim yok" işaretine.
 */
export type QuickFilterId = "acik" | "siparis" | "adres";

export const QUICK_FILTERS: { id: QuickFilterId; label: string }[] = [
  { id: "acik", label: "Şu an açık" },
  { id: "siparis", label: "Sipariş alır" },
  { id: "adres", label: "Adrese gelir" },
];

export type QuickFilterState = Partial<Record<QuickFilterId, boolean>>;

export type FilterableBusiness = BusinessHours & {
  mobile_service?: boolean | null;
  onsite_only?: boolean | null;
  has_products?: boolean;
};

export function takesOrders(business: FilterableBusiness): boolean {
  return !business.onsite_only && business.has_products !== false;
}

export function matchesQuickFilters(
  business: FilterableBusiness,
  filters: QuickFilterState,
  now?: Date,
): boolean {
  if (filters.acik && !isWithinHours(business, now)) return false;
  if (filters.siparis && !takesOrders(business)) return false;
  if (filters.adres && !business.mobile_service) return false;
  return true;
}
