/**
 * Müşteri listelerinin parça parça sunulması (saf mantık, sunucuda çalışır).
 *
 * Sahibin kararı (30 Aralık 2026): müşteriye bütün veri tabanı değil, o an
 * ekranda görmesi gereken kadarı gider. Ana sayfa yalnız kendi bölgesinin
 * raflarını (kategori başına en çok SHELF_LIMIT), listeler sayfa sayfa alır.
 */
import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";
import type { RegionArea } from "./application-region";
import { matchesQuickFilters, type QuickFilterState } from "./business-filters";
import { buildHomeShelves, featuredBusinesses } from "./home-shelves";
import { businessesInRegion } from "./region-view";

/** Listede bir seferde gelen işletme sayısı. */
export const LIST_PAGE_SIZE = 20;

export type HomeFeed = {
  featured: RestaurantSummary[];
  /** Ana kategori → rafın ilk işletmeleri ve o kategorideki toplam. */
  shelves: Record<string, { items: RestaurantSummary[]; total: number }>;
  total: number;
};

export type BusinessPage = {
  items: RestaurantSummary[];
  total: number;
  /** Devamı yoksa null. */
  nextOffset: number | null;
};

export type BusinessPin = Pick<
  RestaurantSummary,
  "id" | "slug" | "name" | "address" | "latitude" | "longitude" | "maps_url"
>;

/** Kartta kullanılmayan konum alanları gönderilmez; harita onları ayrı ister. */
export function toCard(row: RestaurantSummary): RestaurantSummary {
  const {
    address: _address,
    latitude: _latitude,
    longitude: _longitude,
    maps_url: _mapsUrl,
    ...card
  } = row;
  return card;
}

export function buildHomeFeed(
  rows: RestaurantSummary[],
  region: RegionArea | null,
  now?: Date,
): HomeFeed {
  const inRegion = businessesInRegion(rows, region);
  const sectors = [...new Set(inRegion.map((row) => row.sector).filter(Boolean))] as string[];
  const shelves: HomeFeed["shelves"] = {};
  for (const shelf of buildHomeShelves(
    inRegion,
    sectors.map((slug) => ({ slug })),
    now,
  )) {
    shelves[shelf.category.slug] = { items: shelf.items.map(toCard), total: shelf.total };
  }
  return {
    // Bölgeye göre süzülmez ve sıralanmaz: herkes her yerde aynı şeridi görür
    // (sahibin kararı, 31 Aralık 2026).
    featured: featuredBusinesses(rows).map(toCard),
    shelves,
    total: inRegion.length,
  };
}

export function selectBusinesses(
  rows: RestaurantSummary[],
  region: RegionArea | null,
  quick: QuickFilterState = {},
  now?: Date,
): RestaurantSummary[] {
  return businessesInRegion(rows, region).filter((row) => matchesQuickFilters(row, quick, now));
}

export function pageOf(
  rows: RestaurantSummary[],
  offset: number,
  limit = LIST_PAGE_SIZE,
): BusinessPage {
  const end = offset + limit;
  return {
    items: rows.slice(offset, end).map(toCard),
    total: rows.length,
    nextOffset: end < rows.length ? end : null,
  };
}

export function toPin(row: RestaurantSummary): BusinessPin {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    address: row.address ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    maps_url: row.maps_url ?? null,
  };
}

/** Sayfalar arasında sıra kayarsa aynı işletme iki kez çizilmesin. */
export function uniqueById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => !seen.has(row.id) && Boolean(seen.add(row.id)));
}
