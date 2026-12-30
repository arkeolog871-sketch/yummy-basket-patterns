import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";
import {
  matchesSearchTerms,
  productIlikePattern,
  rankSearchMatch,
  searchTokens,
} from "./catalog-search";
import { fetchAllPages } from "./paged-fetch";

const LIST_COLUMNS =
  "id, slug, name, tagline, category, sector, cuisines, rating, review_count, delivery_fee, delivery_type, delivery_minutes, min_order, cover_image_url, logo_url, address, district, city, latitude, longitude, maps_url, mobile_service, onsite_only, opens_at, closes_at, is_open_manual, is_featured";

/** Hazır listenin geçerlilik süresi; gizlenen işletme en geç bu kadar sonra düşer. */
export const CATALOG_TTL_MS = 30_000;

let cached: { rows: RestaurantSummary[]; at: number } | null = null;

/** Yalnız testler için. */
export function resetCatalogCacheForTests() {
  cached = null;
}

/**
 * Yayındaki işletmeler, vitrin sırasıyla. Yalnız herkese açık sütunlar vardır;
 * bu yüzden sonuç sunucu belleğinde ziyaretçiler arasında paylaşılabilir.
 * Bellekte yalnız biten sonuç tutulur, süren istek değil (Workers bir isteğin
 * bağlantısını başka istekte kullandırmaz).
 *
 * YAŞANDI (30 Aralık 2026): ürün durumu her 100 işletme için ayrı ve sırayla
 * soruluyordu; işletme sayısı 160'tan 317'ye çıkınca liste 2 saniyeyi buldu.
 * Artık tek sorguda gelir: her işletmenin yanında satıştaki en çok bir ürünü.
 */
export async function loadActiveCatalog(now = Date.now()): Promise<RestaurantSummary[]> {
  if (cached && now - cached.at < CATALOG_TTL_MS) return cached.rows;
  const { createPublicClient } = await import("./catalog.server");
  const supabase = createPublicClient();
  // Liste sonuna kadar okunur: sabit sınırdayken sınırdan sonraki işletme ne
  // listede ne aramada görünüyordu.
  const base = await fetchAllPages(
    async (from, to) => {
      const { data, error } = await supabase
        .from("restaurants")
        .select(`${LIST_COLUMNS}, menu_items(id)`)
        .eq("is_active", true)
        .eq("menu_items.is_available", true)
        .limit(1, { referencedTable: "menu_items" })
        // Elle sıralanan işletmeler önce (NULL en sona), sonra puana göre.
        .order("display_order", { ascending: true, nullsFirst: false })
        .order("rating", { ascending: false })
        // Sayfalar arasında sıra kaymasın diye sabit son anahtar.
        .order("id", { ascending: true })
        .range(from, to);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    1000,
    50_000,
  );
  // Ürün eklememiş işletme zaten sipariş alamaz; müşteri tarafı bunu elle
  // işaretlenen "yerinde hizmet" ile aynı gösterir.
  const rows = base.map(({ menu_items: products, ...row }) => ({
    ...row,
    has_products: products.length > 0,
  })) as RestaurantSummary[];
  cached = { rows, at: now };
  return rows;
}

/**
 * Arama bellekte yapılır: `ilike` aksana duyarlı ("kuafor" "Kuaför"ü
 * bulamıyordu) ve cümle aramasında kelimeler ayrı ayrı aranmalı.
 */
export async function searchCatalog(
  all: RestaurantSummary[],
  search: string,
): Promise<RestaurantSummary[]> {
  const tokens = searchTokens(search);
  if (tokens.length === 0) {
    return all.filter((row) =>
      matchesSearchTerms(
        [row.name, row.tagline, row.category, row.sector, row.district, row.city],
        search,
      ),
    );
  }

  // Ürün adları da aranır (kutu "İşletme, mutfak veya ürün ara" diyor;
  // canlıda "keratin" hiçbir işletme döndürmüyordu). Veritabanı jokerli
  // desenle daraltır, kesin eşleşme `rankSearchMatch`'te.
  const productsByRestaurant = new Map<string, string[]>();
  if (all.length > 0) {
    const { createPublicClient } = await import("./catalog.server");
    const { data: items, error: itemsError } = await createPublicClient()
      .from("menu_items")
      .select("restaurant_id, name")
      .eq("is_available", true)
      // İşletme kimliğiyle daraltılmaz: yüzlerce kimlik istek adresini
      // taşırır. Listede olmayan işletmenin ürünü aşağıda zaten eşleşmez.
      .or(tokens.map((token) => `name.ilike.${productIlikePattern(token)}`).join(","))
      .limit(1000);
    if (itemsError) {
      // Ürün araması düşerse işletme araması yine çalışsın.
      console.error("[catalog] ürün araması:", itemsError.message);
    }
    for (const item of items ?? []) {
      const list = productsByRestaurant.get(item.restaurant_id) ?? [];
      list.push(item.name);
      productsByRestaurant.set(item.restaurant_id, list);
    }
  }

  return all
    .map((row, order) => ({
      row,
      order,
      match: rankSearchMatch(
        tokens,
        [
          { text: row.name, weight: 4 },
          { text: row.category, weight: 3 },
          { text: row.sector, weight: 3 },
          { text: (row.cuisines ?? []).join(" "), weight: 3 },
          { text: row.tagline, weight: 2 },
          { text: row.district, weight: 1 },
          { text: row.city, weight: 1 },
        ],
        productsByRestaurant.get(row.id) ?? [],
      ),
    }))
    .filter(({ match }) => match.matched > 0)
    .sort(
      (a, b) =>
        b.match.matched - a.match.matched || b.match.score - a.match.score || a.order - b.order,
    )
    .map(({ row, match }) =>
      match.products.length > 0 ? { ...row, matched_products: match.products.slice(0, 3) } : row,
    );
}
