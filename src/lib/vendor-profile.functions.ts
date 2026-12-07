import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";
import { normalizeVendorProfile, vendorProfileSchema } from "./vendor-profile";

const PROFILE_COLUMNS =
  "id, name, category, slug, contact_email, contact_person, contact_phone, tagline, cuisines, mobile_service, address, district, city, latitude, longitude, maps_url, opens_at, closes_at, onsite_only, delivery_type, delivery_fee, min_order, delivery_minutes";

/** İşletme panelindeki "İşletmem" formunun verisi: yalnız atanan işletme. */
export const getVendorProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      // İletişim sütunları istemci rolüne kapalı; işletme yetkisi yukarıda
      // doğrulandıktan sonra yalnız kendi kaydı yetkili istemciyle okunur.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("restaurants")
        .select(PROFILE_COLUMNS)
        .eq("id", restaurantId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Atanan işletme bulunamadı");
      return data;
    }),
  );

/**
 * İşletme kendi bilgilerini kaydeder. İsim, kategori, e-posta ve yayın durumu
 * şemada yok (bkz. vendor-profile.ts); hedef kayıt her zaman oturumun atandığı
 * işletmedir, istemciden kimlik alınmaz.
 */
export const saveVendorProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => vendorProfileSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      const values = normalizeVendorProfile(data);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      // Telefon, işletme girişinde kimlik olarak da kullanılıyor: başka bir
      // işletmenin ya da bekleyen bir başvurunun numarası alınamaz.
      const { isPhoneTaken, DUPLICATE_BUSINESS_PHONE_ERROR } = await import("./business-phone");
      const [others, applications] = await Promise.all([
        supabaseAdmin.from("restaurants").select("contact_phone").neq("id", restaurantId),
        supabaseAdmin.from("business_applications").select("contact_phone").eq("status", "pending"),
      ]);
      if (others.error) throw new Error(others.error.message);
      if (applications.error) throw new Error(applications.error.message);
      const phones = [
        ...(others.data ?? []).map((row) => row.contact_phone),
        ...(applications.data ?? []).map((row) => row.contact_phone),
      ];
      if (isPhoneTaken(values.contact_phone, phones)) {
        throw new Error(DUPLICATE_BUSINESS_PHONE_ERROR);
      }

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.profile.update",
          entity: "restaurants",
          entityId: restaurantId,
          detail: { fields: Object.keys(values) },
        },
        async () => {
          // WhatsApp sabit hatta mesaj iletmez: numara cep değilse sipariş
          // bildirimi kapanır (işletme Hesap sekmesinden yeniden açabilir).
          const { isTurkishMobile } = await import("./phone");
          const whatsappPatch = isTurkishMobile(values.contact_phone)
            ? {}
            : { whatsapp_order_alerts: false };
          const { error } = await supabaseAdmin
            .from("restaurants")
            .update({ ...values, ...whatsappPatch })
            .eq("id", restaurantId);
          if (error) throw new Error(error.message);
          return { ok: true };
        },
      );
    }),
  );
