import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** İşletme kullanıcısının panelde seçili (yoksa ilk) işletmesinin kimliğini döner. */
export async function getVendorRestaurantId(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("vendor_assignments")
    .select("restaurant_id")
    .eq("user_id", userId)
    .order("is_selected", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.restaurant_id ?? null;
}

/** İstemciden gelen işletme kimliği asla kullanılmaz; yalnızca atama kaydı. */
export function vendorOwnsResource(
  assignedRestaurantId: string,
  resourceRestaurantId: string | null | undefined,
): boolean {
  return Boolean(assignedRestaurantId) && resourceRestaurantId === assignedRestaurantId;
}

/**
 * Yetki ihlallerinde tek tip hata: panel 403 ekranına düşer.
 *
 * Kurucu "Telefon doğrulaması zorunlu" anahtarını açtıysa işletmenin iletişim
 * telefonu WhatsApp koduyla doğrulanmadan panel işlemleri yapılamaz.
 * Doğrulama ekranının kendi işlemleri `allowUnverifiedPhone` ile geçer.
 */
export async function assertVendor(
  supabase: SupabaseClient<Database>,
  userId: string,
  options: { allowUnverifiedPhone?: boolean } = {},
): Promise<string> {
  const { assertVerifiedEmail } = await import("./otp.server");
  await assertVerifiedEmail(userId);
  const restaurantId = await getVendorRestaurantId(supabase, userId);
  if (!restaurantId) throw new Error("Forbidden: İşletme yetkisi bulunmuyor");
  if (!options.allowUnverifiedPhone) {
    const { assertRestaurantPhoneVerified } = await import("./phone-verification.server");
    await assertRestaurantPhoneVerified(restaurantId);
  }
  return restaurantId;
}
