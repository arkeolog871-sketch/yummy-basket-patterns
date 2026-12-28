import type { PanelAccess } from "./founder.server";
import { chunk, fetchAllPages } from "./paged-fetch";

/**
 * Bölge yöneticisinin "Bugün" ekranı ve sipariş listesi için sorgular.
 * Hepsi yalnız yetkili bölgelerdeki işletmelerin kimlikleriyle çalışır:
 * çağıran önce `assertPanelAccess` ile erişimi doğrulamış olmalıdır.
 */

const OPEN_STATUSES = ["pending", "confirmed", "preparing", "on_the_way"] as const;
/** İstek adresine sığacak kimlik sayısı. */
const ID_CHUNK = 100;

export type RegionBusinessRef = { id: string; name: string };

export type RegionOverview = {
  businesses: {
    active: number;
    hidden: number;
    emptyCatalog: RegionBusinessRef[];
    withoutMobile: RegionBusinessRef[];
  };
  queue: { applications: number };
  orders: { open: number; today: number };
};

export async function loadRegionOverview(access: PanelAccess): Promise<RegionOverview> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { accessAllowsRegion } = await import("./founder.server");
  const { istanbulDayStart } = await import("./founder-today");
  const { toWhatsAppId } = await import("./whatsapp");

  const [restaurants, applications] = await Promise.all([
    fetchAllPages(async (from, to) => {
      // Ürünlerden yalnız biri çekilir: vitrinin boş olup olmadığını bilmek yeter.
      const { data, error } = await supabaseAdmin
        .from("restaurants")
        .select("id, name, city, district, is_active, contact_phone, menu_items(id)")
        .eq("menu_items.is_available", true)
        .limit(1, { referencedTable: "menu_items" })
        .order("id")
        .range(from, to);
      if (error) throw new Error(error.message);
      return data ?? [];
    }),
    fetchAllPages(async (from, to) => {
      const { data, error } = await supabaseAdmin
        .from("business_applications")
        .select("id, city, district")
        .eq("status", "pending")
        .order("id")
        .range(from, to);
      if (error) throw new Error(error.message);
      return data ?? [];
    }),
  ]);

  const mine = restaurants.filter((row) => accessAllowsRegion(access, row.city, row.district));
  const active = mine.filter((row) => row.is_active);
  const ref = (row: { id: string; name: string }): RegionBusinessRef => ({
    id: row.id,
    name: row.name,
  });

  const todayStart = istanbulDayStart(new Date()).toISOString();
  const counts = await Promise.all(
    chunk(
      mine.map((row) => row.id),
      ID_CHUNK,
    ).map(async (ids) => {
      const [open, today] = await Promise.all([
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .in("restaurant_id", ids)
          .in("status", OPEN_STATUSES),
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .in("restaurant_id", ids)
          .gte("created_at", todayStart),
      ]);
      const failed = open.error ?? today.error;
      if (failed) throw new Error(failed.message);
      return { open: open.count ?? 0, today: today.count ?? 0 };
    }),
  );

  return {
    businesses: {
      active: active.length,
      hidden: mine.length - active.length,
      emptyCatalog: active.filter((row) => row.menu_items.length === 0).map(ref),
      withoutMobile: active.filter((row) => !toWhatsAppId(row.contact_phone)).map(ref),
    },
    queue: {
      applications: applications.filter((row) => accessAllowsRegion(access, row.city, row.district))
        .length,
    },
    orders: {
      open: counts.reduce((sum, item) => sum + item.open, 0),
      today: counts.reduce((sum, item) => sum + item.today, 0),
    },
  };
}

/**
 * Yetkili bölgedeki işletmelerin son siparişleri. Eskiden bütün ülkenin son 50
 * siparişi çekilip sonra süzülüyordu; başka bölgeler yoğunken yöneticinin
 * kendi siparişleri listeye hiç giremiyordu.
 */
export async function loadRegionOrders(restaurantIds: string[], columns: string, limit = 50) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const pages = await Promise.all(
    chunk(restaurantIds, ID_CHUNK).map(async (ids) => {
      const { data, error } = await supabaseAdmin
        .from("orders")
        .select(columns)
        .in("restaurant_id", ids)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Array<{ created_at: string }>;
    }),
  );
  return pages
    .flat()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}
