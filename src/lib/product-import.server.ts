/**
 * Toplu ürün aktarımının sunucu tarafı yardımcıları.
 *
 * Bu işlevler product-import.functions.ts içinde dışa açıkken tarayıcı
 * paketine de giriyor, içlerindeki sunucu modülü çağrıları yüzünden istemci
 * derlemesi (önizleme) hiç açılmıyordu. Sunucuya özel dosyada dururlar.
 */
import { importAccessPath } from "./product-import";

/**
 * Aktarımı kimin yapabileceği: işletme kendi kataloğunu, kurucu/bölge
 * yöneticisi ise yetki alanındaki işletmenin kataloğunu aktarabilir.
 * İstemciden gelen restaurantId asla doğrudan kullanılmaz.
 */
export async function assertImportAccess(
  context: {
    supabase: Parameters<typeof import("./vendor.server").assertVendor>[0];
    userId: string;
    claims: unknown;
  },
  restaurantId: string,
): Promise<void> {
  const { getVendorRestaurantId } = await import("./vendor.server");
  const ownRestaurantId = await getVendorRestaurantId(context.supabase, context.userId);
  if (importAccessPath(ownRestaurantId, restaurantId) === "own") {
    // İşletme kendi kataloğunu aktarıyor.
    const { assertVerifiedEmail } = await import("./otp.server");
    await assertVerifiedEmail(context.userId);
    return;
  }
  // Hedef başka bir işletme: panel yetkisine bak. Vendor kaydının tutmamasına
  // bakarak burada kısa devre YAPMA (importAccessPath'in açıklamasına bak).
  const { assertPanelAccess, assertRestaurantInScope } = await import("./founder.server");
  const access = await assertPanelAccess(context.supabase, context.userId, context.claims as never);
  await assertRestaurantInScope(access, restaurantId);
}

const normalizeName = (value: string) => value.trim().toLocaleLowerCase("tr");
export { normalizeName };

/** Dosyadaki kategori adlarını işletmenin kategorilerine bağlar, eksikleri açar. */
export async function resolveCategories(
  restaurantId: string,
  names: string[],
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  if (names.length === 0) return resolved;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const existing = await supabaseAdmin
    .from("menu_categories")
    .select("id, name, position")
    .eq("restaurant_id", restaurantId)
    .limit(1000);
  if (existing.error) throw new Error(existing.error.message);

  for (const row of existing.data ?? []) resolved.set(normalizeName(row.name), row.id);

  const missing = names.filter((name) => !resolved.has(normalizeName(name)));
  if (missing.length === 0) return resolved;

  let position = Math.max(0, ...(existing.data ?? []).map((row) => row.position ?? 0)) + 1;
  const created = await supabaseAdmin
    .from("menu_categories")
    .insert(missing.map((name) => ({ restaurant_id: restaurantId, name, position: position++ })))
    .select("id, name");
  if (created.error) throw new Error(created.error.message);
  for (const row of created.data ?? []) resolved.set(normalizeName(row.name), row.id);
  return resolved;
}

export type CatalogEntry = {
  name: string;
  image_url: string | null;
  unit: string | null;
  default_vat_rate: number | null;
};

/** Barkodları ortak katalogda arar: ad ve görsel buradan gelir. */
export async function lookupCatalog(barcodes: string[]): Promise<Map<string, CatalogEntry>> {
  const found = new Map<string, CatalogEntry>();
  if (barcodes.length === 0) return found;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("product_catalog")
    .select("barcode, name, image_url, unit, default_vat_rate")
    .in("barcode", barcodes);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    found.set(row.barcode, {
      name: row.name,
      image_url: row.image_url,
      unit: row.unit,
      default_vat_rate: row.default_vat_rate,
    });
  }
  return found;
}

/**
 * Katalogda olmayan barkodları katalogla. Var olan kaydın üstüne YAZMAZ:
 * katalog elle düzeltilmiş olabilir, marketin "COCA COLA 1LT PET" yazımı onu
 * bozmamalı. Katalog böylece her yeni marketle kendiliğinden zenginleşir.
 */
export async function contributeToCatalog(
  restaurantId: string,
  rows: {
    barcode: string | null;
    name: string | null;
    unit: string | null;
    vatRate: number | null;
  }[],
): Promise<void> {
  const candidates = rows.filter(
    (row): row is typeof row & { barcode: string; name: string } =>
      Boolean(row.barcode) && Boolean(row.name),
  );
  if (candidates.length === 0) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("product_catalog").upsert(
    candidates.map((row) => ({
      barcode: row.barcode,
      name: row.name,
      unit: row.unit,
      default_vat_rate: row.vatRate,
      first_seen_restaurant_id: restaurantId,
    })),
    { onConflict: "barcode", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
}
