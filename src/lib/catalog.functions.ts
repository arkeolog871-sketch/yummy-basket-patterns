import type { PublicProductSize } from "./product-sizes";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { buildHomeFeed, pageOf, selectBusinesses, toPin } from "@/lib/catalog-list";
import { businessesInRegion } from "@/lib/region-view";

const regionSchema = z
  .object({ city: z.string().trim().min(1).max(60), district: z.string().trim().min(1).max(60) })
  .nullish();

const filterSchema = z.object({
  search: z.string().trim().max(80).optional(),
  category: z.string().trim().max(40).optional(),
  sector: z.string().trim().max(40).optional(),
  quick: z
    .object({
      acik: z.boolean().optional(),
      siparis: z.boolean().optional(),
      adres: z.boolean().optional(),
    })
    .optional(),
  region: regionSchema,
});

const pageSchema = filterSchema.extend({
  offset: z.number().int().min(0).max(50_000).default(0),
});

/** Süzgeçlere uyan işletmeler; liste ve harita aynı sonucu kullanır. */
async function matchingBusinesses(data: z.infer<typeof filterSchema>) {
  const { loadActiveCatalog, searchCatalog } = await import("./catalog-list.server");
  const rows = (await loadActiveCatalog()).filter(
    (row) =>
      (!data.category || row.category === data.category) &&
      (!data.sector || row.sector === data.sector),
  );
  const found = data.search ? await searchCatalog(rows, data.search) : rows;
  const { acik = false, siparis = false, adres = false } = data.quick ?? {};
  return selectBusinesses(found, data.region ?? null, { acik, siparis, adres });
}

/** Ana sayfa vitrini: bölgenin öne çıkanları ve her rafın ilk işletmeleri. */
export const getHomeFeed = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ region: regionSchema }).parse(input ?? {}))
  .handler(async ({ data }) => {
    const { loadActiveCatalog } = await import("./catalog-list.server");
    return buildHomeFeed(await loadActiveCatalog(), data.region ?? null);
  });

/** İşletme listesinin bir sayfası; devamı kaydırdıkça istenir. */
export const listRestaurants = createServerFn({ method: "GET" })
  .validator((input: unknown) => pageSchema.parse(input ?? {}))
  .handler(async ({ data }) => pageOf(await matchingBusinesses(data), data.offset));

/** Haritadaki iğneler: yalnız ad ve konum. */
export const listBusinessPins = createServerFn({ method: "GET" })
  .validator((input: unknown) => filterSchema.parse(input ?? {}))
  .handler(async ({ data }) => (await matchingBusinesses(data)).map(toPin));

/** Bölgedeki işletme türleri ve sayıları. */
export const listCategories = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ region: regionSchema }).parse(input ?? {}))
  .handler(async ({ data }) => {
    const { loadActiveCatalog } = await import("./catalog-list.server");
    const counts = new Map<string, number>();
    for (const row of businessesInRegion(await loadActiveCatalog(), data.region ?? null)) {
      counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
    }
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
