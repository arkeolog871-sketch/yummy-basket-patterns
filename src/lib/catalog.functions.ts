import type { PublicProductSize } from "./product-sizes";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  matchesSearchTerms,
  productIlikePattern,
  rankSearchMatch,
  searchTokens,
} from "@/lib/catalog-search";
import { chunk, fetchAllPages } from "@/lib/paged-fetch";

const LIST_COLUMNS =
  "id, slug, name, tagline, category, sector, cuisines, rating, review_count, delivery_fee, delivery_type, delivery_minutes, min_order, cover_image_url, logo_url, address, district, city, latitude, longitude, maps_url, mobile_service, onsite_only, opens_at, closes_at, is_open_manual, is_featured";

const listSchema = z.object({
  search: z.string().trim().max(80).optional(),
  category: z.string().trim().max(40).optional(),
  sector: z.string().trim().max(40).optional(),
});

export const listRestaurants = createServerFn({ method: "GET" })
  .validator((input: unknown) => listSchema.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { createPublicClient } = await import("./catalog.server");
    const supabase = createPublicClient();

    // Liste sayfa sayfa sonuna kadar okunur: tek istekte 100 kayıtla
    // sınırlıyken 101. işletme ne listede ne aramada görünüyordu.
    const base = await fetchAllPages(async (from, to) => {
      let query = supabase
        .from("restaurants")
        .select(LIST_COLUMNS)
        .eq("is_active", true)
        // Elle sıralanan işletmeler önce (NULL en sona), sonra puana göre.
        .order("display_order", { ascending: true, nullsFirst: false })
        .order("rating", { ascending: false })
        // Sayfalar arasında sıra kaymasın diye sabit son anahtar.
        .order("id", { ascending: true })
        .range(from, to);

      if (data.category) query = query.eq("category", data.category);
      if (data.sector) query = query.eq("sector", data.sector);

      const { data: rows, error } = await query;
      if (error) throw new Error(error.message);
      return rows ?? [];
    });

    // Ürün eklememiş işletme zaten sipariş alamaz (sepete eklenecek bir şey
    // yok); müşteri tarafı bunu manuel "yerinde hizmet" (onsite_only) ile
    // aynı şekilde gösteriyor — aksi hâlde teslimat süresi/ücreti gibi
    // yanıltıcı bilgiler boş bir işletme için de görünüyordu.
    const withProducts = new Set<string>();
    if (base.length > 0) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        // Kimlikler parçalara bölünür (istek adresi uzamasın) ve her parça
        // sonuna kadar okunur (varsayılan 1000 satır sınırı işletmeyi yanlışlıkla
        // "ürünsüz" göstermesin).
        for (const ids of chunk(
          base.map((row) => row.id),
          100,
        )) {
          const productRows = await fetchAllPages(
            async (from, to) => {
              const { data: page, error: productsError } = await supabaseAdmin
                .from("menu_items")
                .select("restaurant_id")
                .eq("is_available", true)
                .in("restaurant_id", ids)
                .order("id", { ascending: true })
                .range(from, to);
              if (productsError) throw new Error(productsError.message);
              return page ?? [];
            },
            1000,
            20_000,
          );
          for (const item of productRows) withProducts.add(item.restaurant_id);
        }
      } catch (productsError) {
        // Servis anahtarı yoksa (yerel/ön izleme) hiçbir işletmeyi "ürünsüz"
        // sayma — var olan davranış bozulmasın.
        console.error("[catalog] ürün durumu kontrol edilemedi:", productsError);
        for (const row of base) withProducts.add(row.id);
      }
    }

    const all: Array<
      (typeof base)[number] & { matched_products?: string[]; has_products: boolean }
    > = base.map((row) => ({ ...row, has_products: withProducts.has(row.id) }));
    if (!data.search) return all;

    // Arama bellekte yapılır: `ilike` aksana duyarlı ("kuafor" "Kuaför"ü
    // bulamıyordu) ve cümle aramasında kelimeler ayrı ayrı aranmalı.
    const tokens = searchTokens(data.search);
    if (tokens.length === 0) {
      return all.filter((row) =>
        matchesSearchTerms(
          [row.name, row.tagline, row.category, row.sector, row.district, row.city],
          data.search as string,
        ),
      );
    }

    // Ürün adları da aranır (kutu "İşletme, mutfak veya ürün ara" diyor;
    // canlıda "keratin" hiçbir işletme döndürmüyordu). Veritabanı jokerli
    // desenle daraltır, kesin eşleşme `rankSearchMatch`'te.
    const productsByRestaurant = new Map<string, string[]>();
    if (all.length > 0) {
      const { data: items, error: itemsError } = await supabase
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
  });

export const listCategories = createServerFn({ method: "GET" }).handler(async () => {
  const { createPublicClient } = await import("./catalog.server");
  const supabase = createPublicClient();

  const { data, error } = await supabase
    .from("restaurants")
    .select("category")
    .eq("is_active", true);
  if (error) throw new Error(error.message);

  const counts = new Map<string, number>();
  for (const row of data ?? []) counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "tr"));
});

export const getRestaurantBySlug = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ slug: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data }) => {
    const { createPublicClient } = await import("./catalog.server");
    const supabase = createPublicClient();

    const detailColumns =
      "id, slug, name, tagline, category, sector, cuisines, rating, review_count, delivery_fee, delivery_type, delivery_minutes, min_order, cover_image_url, logo_url, is_active, address, district, city, latitude, longitude, maps_url, mobile_service, onsite_only, opens_at, closes_at, is_open_manual, created_at, updated_at";
    const withPhone = `${detailColumns}, contact_phone`;

    const primary = await supabase
      .from("restaurants")
      .select(withPhone)
      .eq("slug", data.slug)
      .eq("is_active", true)
      .maybeSingle();
    let restaurant = primary.data;
    const error = primary.error;
    if (error) {
      const permissionDenied =
        error.code === "42501" || /contact_phone|permission denied|42501/i.test(error.message);
      if (!permissionDenied) throw new Error(error.message);
      const fallback = await supabase
        .from("restaurants")
        .select(detailColumns)
        .eq("slug", data.slug)
        .eq("is_active", true)
        .maybeSingle();
      if (fallback.error) throw new Error(fallback.error.message);
      restaurant = fallback.data
        ? { ...fallback.data, contact_phone: null as string | null }
        : null;
      if (restaurant) {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: phoneRow } = await supabaseAdmin
            .from("restaurants")
            .select("contact_phone")
            .eq("id", restaurant.id)
            .maybeSingle();
          restaurant = {
            ...restaurant,
            contact_phone: phoneRow?.contact_phone ?? null,
          };
        } catch {
          // Servis anahtarı yoksa kart gizlenir; sabit numara yazılmaz.
        }
      }
    }
    if (!restaurant) return null;

    // Stok bilgisi ürün listesini beklemeden aynı anda çekilir (eskiden
    // ürünler geldikten sonra ayrı bir tur daha bekleniyordu).
    const [
      { data: categories },
      { data: items },
      { data: gallery },
      { data: reviews },
      stockFlags,
    ] = await Promise.all([
      supabase
        .from("menu_categories")
        .select("id, name, position")
        .eq("restaurant_id", restaurant.id)
        .order("position"),
      supabase
        .from("menu_items")
        .select("id, name, description, price, image_url, is_popular, category_id")
        .eq("restaurant_id", restaurant.id)
        .eq("is_available", true)
        .order("name"),
      supabase
        .from("business_media")
        .select("id, url")
        .eq("restaurant_id", restaurant.id)
        .eq("kind", "gallery")
        .order("position"),
      supabase
        .from("reviews")
        .select(
          "id, rating, comment, author_name, created_at, verified_order_id, seller_reply, seller_reply_at",
        )
        .eq("restaurant_id", restaurant.id)
        .order("created_at", { ascending: false })
        .limit(50),
      readStockFlags(restaurant.id),
    ]);

    const menuItems = items ?? [];

    return {
      restaurant,
      categories: categories ?? [],
      items: menuItems.map((item) => ({
        ...item,
        in_stock: stockFlags.get(item.id)?.sellable ?? true,
        // Bedenli üründe müşteri beden seçer; stok sayısı gitmez, yalnız var/tükendi.
        sizes: stockFlags.get(item.id)?.sizes ?? null,
      })),
      gallery: gallery ?? [],
      reviews: reviews ?? [],
    };
  });

/**
 * `stock_quantity` vitrine kapalıdır (20260904140000_security_audit_grants.sql):
 * rakip işletme stok seviyesini görmemeli. Ama stoğu biten ürün sipariş
 * RPC'sinde reddediliyor ve müşteri bunu ancak "Siparişi onayla" adımında
 * öğreniyordu. Sayı sunucuda okunup boole'ye indirgeniyor; tarayıcıya yalnızca
 * "satılabilir mi" bilgisi gidiyor.
 *
 * Servis anahtarı yoksa harita boş döner ve çağıran taraf ürünü satılabilir
 * sayar: stok bilgisi eksikken vitrini kapatmak, mevcut davranışı bozar.
 */
type StockFlag = { sellable: boolean; sizes: PublicProductSize[] | null };

async function readStockFlags(restaurantId: string): Promise<Map<string, StockFlag>> {
  const flags = new Map<string, StockFlag>();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Vitrindeki ürünlerle aynı küme (işletme + satışta), kimlik listesi
    // beklemeden. Eskiden `.in("id", ids)` binlerce kimlikle adres sınırını da
    // aşabiliyordu; o durumda bilgi boş dönüp ürünler satılabilir sayılıyordu.
    const { data, error } = await supabaseAdmin
      .from("menu_items")
      .select("id, stock_quantity, sizes")
      .eq("restaurant_id", restaurantId)
      .eq("is_available", true);
    if (error || !data) return flags;
    const { isSellableStock } = await import("./orders-stock");
    const { parseSizes, toPublicSizes } = await import("./product-sizes");
    for (const row of data) {
      flags.set(row.id, {
        sellable: isSellableStock(row.stock_quantity),
        sizes: toPublicSizes(parseSizes(row.sizes)),
      });
    }
  } catch {
    // Servis anahtarı yok; stok bilgisi olmadan ürün gizlenmez.
  }
  return flags;
}
