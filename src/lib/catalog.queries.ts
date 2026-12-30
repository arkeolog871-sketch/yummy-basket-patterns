import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import {
  getHomeFeed,
  getRestaurantBySlug,
  listBusinessPins,
  listCategories,
  listRestaurants,
} from "@/lib/catalog.functions";
import { foldRegionName, type RegionArea } from "@/lib/application-region";
import type { QuickFilterState } from "@/lib/business-filters";

export type HomeSearch = {
  kategori?: string | undefined;
  q?: string | undefined;
};
export type RestoranSearch = { q?: string | undefined; kategori?: string | undefined };

export type BusinessListFilters = {
  search?: string | undefined;
  /** İşletme türü (ör. "Kuaför"). */
  category?: string | undefined;
  /** Ana kategori (ör. "kisisel-bakim"). */
  sector?: string | undefined;
  quick?: QuickFilterState | undefined;
};

const regionKey = (region: RegionArea | null) =>
  region ? `${foldRegionName(region.city)}|${foldRegionName(region.district)}` : "";

const filterKey = ({ search, category, sector, quick }: BusinessListFilters) =>
  [
    search ?? "",
    category ?? "",
    sector ?? "",
    [quick?.acik && "acik", quick?.siparis && "siparis", quick?.adres && "adres"]
      .filter(Boolean)
      .join(","),
  ] as const;

/** Ana sayfa vitrini: yalnız bölgenin öne çıkanları ve raflarının ilk kartları. */
export function homeFeedQuery(region: RegionArea | null) {
  return queryOptions({
    queryKey: ["home-businesses", "vitrin", regionKey(region)],
    queryFn: () => getHomeFeed({ data: { region } }),
  });
}

/** Kaydırdıkça devamı gelen işletme listesi. */
export function businessListQuery(filters: BusinessListFilters, region: RegionArea | null) {
  return infiniteQueryOptions({
    queryKey: ["restaurants", "liste", regionKey(region), ...filterKey(filters)],
    queryFn: ({ pageParam }) =>
      listRestaurants({ data: { ...filters, region, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
  });
}

/** Harita iğneleri; yalnız harita ekrana yaklaşınca istenir. */
export function businessPinsQuery(filters: BusinessListFilters, region: RegionArea | null) {
  return queryOptions({
    queryKey: ["restaurants", "harita", regionKey(region), ...filterKey(filters)],
    queryFn: () => listBusinessPins({ data: { ...filters, region } }),
  });
}

export function categoriesQuery(region: RegionArea | null) {
  return queryOptions({
    queryKey: ["categories", regionKey(region)],
    queryFn: () => listCategories({ data: { region } }),
  });
}

export function restaurantDetailQuery(slug: string) {
  return queryOptions({
    queryKey: ["restaurant", slug],
    queryFn: () => getRestaurantBySlug({ data: { slug } }),
  });
}
