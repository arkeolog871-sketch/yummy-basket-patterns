import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  PHONE_FORMAT_MESSAGE,
  WHATSAPP_MOBILE_MESSAGE,
  isTurkishMobile,
  normalizePhone,
} from "./phone";
import { isSlugTaken } from "./business-slug";
import { runServerFn } from "./public-error";
import {
  isMissingColumnError,
  parseTypography,
  SITE_SETTINGS_BASE_COLUMNS,
  SITE_SETTINGS_COLUMNS_WITH_TYPOGRAPHY,
} from "./typography";
import type { Json } from "@/integrations/supabase/types";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Geçerli bir renk kodu girin");

const settingsSchema = z.object({
  brand_name: z.string().trim().min(2).max(40),
  primary_color: hexColor,
  accent_color: hexColor,
  secondary_color: hexColor,
  background_color: hexColor,
  warm_color: hexColor,
  theme_mode: z.enum(["light", "dark", "system"]),
  layout_variant: z.enum(["classic", "compact", "spotlight"]),
});

const founderContactSchema = z.object({
  founder_contact_phone: z
    .string()
    .trim()
    .min(10, "Telefon numarası en az 10 haneli olmalı")
    .max(30)
    .regex(/^[0-9+()\s-]{10,30}$/, "Geçerli bir telefon numarası girin"),
  founder_contact_email: z
    .string()
    .trim()
    .max(160)
    .email("Geçerli bir e-posta girin")
    .transform((value) => value.toLowerCase()),
});

const footerSchema = z.object({
  footer_tagline: z.string().trim().min(2).max(160),
  footer_delivery_hours: z.string().trim().min(2).max(80),
});

export const updateFooterContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => footerSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    const { logAudit } = await import("./audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    try {
      await assertFounder(context.supabase, context.userId, context.claims as never);
    } catch (error) {
      await logAudit({
        actorId: context.userId,
        actorEmail,
        action: "footer.update",
        entity: "site_settings",
        entityId: "global",
        status: "denied",
        detail: { reason: error instanceof Error ? error.message : "Sayfa yöneticisi yetkisi yok" },
      });
      throw error instanceof Error
        ? error
        : new Error("Bu işlem için sayfa yöneticisi yetkisi gerekiyor");
    }
    return audited(
      {
        actorId: context.userId,
        actorEmail,
        action: "footer.update",
        entity: "site_settings",
        entityId: "global",
        detail: { ...data },
      },
      async () => {
        // Yazma sunucu anahtarıyla: kullanıcının kendi oturumu site ayarlarına
        // doğrudan yazamaz (assertFounder iki adımlı doğrulamayı burada denetler).
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("site_settings").update(data).eq("id", "global");
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export const updateFounderContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => founderContactSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "founder_contact.update",
        entity: "site_settings",
        entityId: "global",
        detail: { ...data },
      },
      async () => {
        // Yazma sunucu anahtarıyla: kullanıcının kendi oturumu site ayarlarına
        // doğrudan yazamaz (assertFounder iki adımlı doğrulamayı burada denetler).
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("site_settings").update(data).eq("id", "global");
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

// Kurucunun/sayfa yöneticisinin işletme adına yüklediği görsel (ürün fotoğrafı
// veya işletme kapak görseli). data URL öneki olmadan base64; vendor tarafındaki
// sınırlarla aynı (~4MB, PNG/JPG/WEBP/AVIF).
const uploadedImageSchema = z.object({
  fileName: z.string().trim().min(1).max(160),
  contentType: z
    .string()
    .trim()
    .regex(/^image\/(png|jpeg|jpg|webp|avif)$/, "Desteklenmeyen görsel türü"),
  base64: z.string().min(16).max(6_000_000),
});

const businessSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Sadece küçük harf, rakam ve tire"),
  name: z.string().trim().min(2).max(80),
  tagline: z.string().trim().max(160).nullable().default(null),
  category: z.string().trim().min(2).max(40),
  sector: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Sadece küçük harf, rakam ve tire")
    .default("yemek"),
  cuisines: z.array(z.string().trim().min(1).max(30)).max(8).default([]),
  delivery_minutes: z.number().int().min(0).max(600),
  delivery_fee: z.number().min(0).max(10000),
  min_order: z.number().min(0).max(100000),
  // Yerinde hizmet: işletme dışarıya sipariş/teslimat yapmıyor. Kaydederken
  // teslimat ücreti/min. sepet 0'a sabitlenir (bkz. handler).
  onsite_only: z.boolean().default(false),
  cover_image_url: z.string().trim().max(500).nullable().default(null),
  // Telefondan/galeriden yüklenen kapak görseli (opsiyonel). Varsa yüklenip
  // cover_image_url onunla değiştirilir; yoksa metin alanı kullanılır.
  coverImage: uploadedImageSchema.nullable().optional(),
  // İş yeri yok (gezici hizmet): kaydederken konum alanları temizlenir.
  mobile_service: z.boolean().default(false),
  address: z.string().trim().max(240).nullable().default(null),
  district: z.string().trim().max(80).nullable().default(null),
  city: z.string().trim().max(80).nullable().default(null),
  latitude: z.number().min(-90).max(90).nullable().default(null),
  longitude: z.number().min(-180).max(180).nullable().default(null),
  maps_url: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value === "" || /^https?:\/\//i.test(value), "Geçerli bir bağlantı girin")
    .nullable()
    .default(null),
  contact_email: z
    .string()
    .trim()
    .max(160)
    .email("Geçerli bir e-posta girin")
    .transform((value) => value.toLowerCase()),
  contact_phone: z
    .string()
    .trim()
    .max(30)
    .refine((value) => normalizePhone(value) !== null, PHONE_FORMAT_MESSAGE),
  // İşletme adından ayrı: yetkilinin kişisel ad soyadı. profiles.full_name'e yazılır.
  contact_person: z.string().trim().min(2, "Yetkili ad soyad girin").max(120),
  is_active: z.boolean().default(true),
  // Ana sayfa "Öne çıkanlar" şeridi. Yalnız kurucu değiştirir (aşağıda);
  // gönderilmezse mevcut değer korunur.
  is_featured: z.boolean().optional(),
  // Yeni siparişte işletmenin numarasına WhatsApp mesajı. İşletmenin onayı
  // alınarak kurucu açar; gönderilmezse mevcut değer korunur.
  whatsapp_order_alerts: z.boolean().optional(),
});

const timeField = z
  .string()
  .trim()
  .regex(/^\d{2}:\d{2}$/, "Saati SS:DD biçiminde girin")
  .nullable()
  .default(null);

const businessHoursFields = {
  opens_at: timeField,
  closes_at: timeField,
  is_open_manual: z.boolean().default(true),
};

const businessWithHoursSchema = businessSchema.extend(businessHoursFields);

const menuCategorySchema = z.object({
  id: z.string().uuid().optional(),
  restaurant_id: z.string().uuid(),
  name: z.string().trim().min(2).max(60),
  position: z.number().int().min(0).max(999).default(0),
});

const menuItemSchema = z.object({
  id: z.string().uuid().optional(),
  restaurant_id: z.string().uuid(),
  category_id: z.string().uuid().nullable().default(null),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullable().default(null),
  price: z.number().min(0).max(100000),
  image_url: z.string().trim().max(500).nullable().default(null),
  // Telefondan/galeriden yüklenen fotoğraf (opsiyonel). Varsa yüklenip
  // image_url onunla değiştirilir; yoksa image_url metni kullanılır.
  image: uploadedImageSchema.nullable().optional(),
  is_popular: z.boolean().default(false),
  is_available: z.boolean().default(true),
  stock_quantity: z.number().int().min(0).max(1_000_000).default(100),
});

export const getSiteSettings = createServerFn({ method: "GET" }).handler(async () => {
  const { createPublicClient } = await import("./catalog.server");
  const supabase = createPublicClient();
  const withTypography = await supabase
    .from("site_settings")
    .select(SITE_SETTINGS_COLUMNS_WITH_TYPOGRAPHY)
    .eq("id", "global")
    .maybeSingle();
  if (withTypography.error && isMissingColumnError(withTypography.error, "typography")) {
    const fallback = await supabase
      .from("site_settings")
      .select(SITE_SETTINGS_BASE_COLUMNS)
      .eq("id", "global")
      .maybeSingle();
    if (fallback.error) {
      console.error("[getSiteSettings]", fallback.error.message);
      return null;
    }
    return fallback.data;
  }
  if (withTypography.error) {
    console.error("[getSiteSettings]", withTypography.error.message);
    return null;
  }
  return withTypography.data;
});

export const getFounderStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isFounderUser } = await import("./founder.server");
    const isFounder = await isFounderUser(context.supabase, context.userId);
    const { count, error } = await context.supabase
      .from("user_roles")
      .select("id", { count: "exact", head: true })
      .eq("role", "founder");
    if (error) throw new Error(error.message);
    return { isFounder, founderExists: (count ?? 0) > 0 || isFounder };
  });

export const claimFounder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertVerifiedEmail } = await import("./otp.server");
    await assertVerifiedEmail(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { logAudit } = await import("./audit.server");
    const actorEmail = (context.claims as { email?: string } | null)?.email ?? null;
    const allowedBootstrapEmails = (process.env["FOUNDER_BOOTSTRAP_EMAILS"] ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    if (!actorEmail || !allowedBootstrapEmails.includes(actorEmail.trim().toLowerCase())) {
      await logAudit({
        actorId: context.userId,
        actorEmail,
        action: "founder.claim",
        entity: "user_roles",
        status: "denied",
        detail: { reason: "Sayfa yöneticisi bootstrap allowlist dışında" },
      });
      throw new Error(
        "Sayfa yöneticisi hesabı deployment yöneticisi tarafından yetkilendirilmelidir.",
      );
    }
    const { count, error } = await supabaseAdmin
      .from("user_roles")
      .select("id", { count: "exact", head: true })
      .eq("role", "founder");
    if (error) throw new Error(error.message);
    if ((count ?? 0) > 0) {
      await logAudit({
        actorId: context.userId,
        actorEmail,
        action: "founder.claim",
        entity: "user_roles",
        status: "denied",
        detail: { reason: "Sayfa yöneticisi profili zaten tanımlı" },
      });
      throw new Error("Sayfa yöneticisi profili zaten tanımlı");
    }

    const { error: insertError } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: context.userId, role: "founder" });
    if (insertError) throw new Error(insertError.message);
    await logAudit({
      actorId: context.userId,
      actorEmail,
      action: "founder.claim",
      entity: "user_roles",
      entityId: context.userId,
    });
    return { ok: true };
  });

export const updateSiteSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => settingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "settings.update",
        entity: "site_settings",
        entityId: "global",
        detail: { ...data },
      },
      async () => {
        // Yazma sunucu anahtarıyla: kullanıcının kendi oturumu site ayarlarına
        // doğrudan yazamaz (assertFounder iki adımlı doğrulamayı burada denetler).
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("site_settings").update(data).eq("id", "global");
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export const updateTypography = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => parseTypography(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "typography.update",
        entity: "site_settings",
        entityId: "global",
        detail: { scaleRatio: data.scaleRatio, fontFamily: data.fontFamily },
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin
          .from("site_settings")
          .update({ typography: data as unknown as NonNullable<Json> })
          .eq("id", "global");
        if (error) {
          if (isMissingColumnError(error, "typography")) {
            throw new Error(
              "Tipografi sütunu henüz yok. Lütfen site_settings şema güncellemesini uygulayın.",
            );
          }
          throw new Error(error.message);
        }
        return { ok: true };
      },
    );
  });

export const listAdminData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, accessAllowsRegion } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      // Kurucu doğrulandıktan sonra iletişim alanlarını da okuyabilmek için yetkili istemci.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      // Sayfa sayfa sonuna kadar okunur: sabit sınır (1000) aşılınca sonraki
      // işletmeler panelde ne listede ne filtrede görünürdü. Menü kategorileri/ürünleri artık burada tüm
      // kataloğu çekmiyor — her işletmenin binlerce ürünü olabileceğinden
      // listBusinessCatalog ile tek işletme seçildiğinde ayrıca çekiliyor.
      const { fetchAllPages } = await import("./paged-fetch");
      // Panel, müşterinin gördüğü etkin sırayla dizilir ki yukarı/aşağı
      // taşıma sezgisel olsun: elle sıra (NULL en sona), sonra puan, sonra ad.
      // Kimlik sırası eşit kayıtların sayfalar arasında atlanmasını önler.
      const businesses = await fetchAllPages(
        async (from, to) => {
          const { data, error } = await supabaseAdmin
            .from("restaurants")
            .select("*")
            .order("display_order", { ascending: true, nullsFirst: false })
            .order("rating", { ascending: false })
            .order("name")
            .order("id")
            .range(from, to);
          if (error) throw new Error(error.message);
          return data ?? [];
        },
        1000,
        50_000,
      );

      // Bölge yöneticisi yalnızca kendisine atanan şehir/ilçedekileri görür.
      return {
        businesses: businesses.filter((business) =>
          accessAllowsRegion(access, business.city, business.district),
        ),
      };
    }),
  );

/** Son siparişler; işletme listesinden ayrı ki sipariş ekranı onu beklemesin. */
export const listAdminOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, accessAllowsRegion } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const ORDER_COLUMNS =
        "id, restaurant_id, status, payment_status, total, recipient_name, phone, street, district, city, created_at, restaurants(name)";
      const recentOrders = () =>
        supabaseAdmin
          .from("orders")
          .select(ORDER_COLUMNS)
          .order("created_at", { ascending: false })
          .limit(50);
      if (access.isOwner) {
        const { data, error } = await recentOrders();
        if (error) throw new Error(error.message);
        return data ?? [];
      }
      // Bölge yöneticisi: ada göre değil kimliğe göre süzülür; başka bölgede
      // aynı adlı bir işletme varsa onun siparişleri görünmesin.
      const { data: rows, error } = await supabaseAdmin
        .from("restaurants")
        .select("id, city, district")
        .limit(1000);
      if (error) throw new Error(error.message);
      const { loadRegionOrders } = await import("./region-overview.server");
      return (await loadRegionOrders(
        (rows ?? [])
          .filter((row) => accessAllowsRegion(access, row.city, row.district))
          .map((row) => row.id),
        ORDER_COLUMNS,
      )) as unknown as NonNullable<Awaited<ReturnType<typeof recentOrders>>["data"]>;
    }),
  );

/**
 * Tek bir işletmenin menü kategorilerini ve ürünlerini döner. Kurucu paneli
 * kategori/ürün sekmelerinde tüm kataloğu değil, seçilen işletmenin
 * kataloğunu çeker — işletme sayısı ve ürün sayısı ne kadar büyürse büyüsün
 * (300+ işletme, işletme başına binlerce ürün) payload her zaman tek
 * işletmenin boyutuyla sınırlı kalır.
 */
export const listBusinessCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ restaurantId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, assertRestaurantInScope } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      await assertRestaurantInScope(access, data.restaurantId);
      // Ürünler için: müşteri tarafı is_available=true dışını göremez, kurucunun
      // satışta olmayan ürünleri de düzenleyebilmesi için yetkili istemci gerekli.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const [categories, items] = await Promise.all([
        supabaseAdmin
          .from("menu_categories")
          .select("*")
          .eq("restaurant_id", data.restaurantId)
          .order("position")
          .limit(1000),
        supabaseAdmin
          .from("menu_items")
          .select("*")
          .eq("restaurant_id", data.restaurantId)
          .order("name")
          .limit(2000),
      ]);

      const firstError = categories.error ?? items.error ?? null;
      if (firstError) throw new Error(firstError.message);

      return {
        categories: categories.data ?? [],
        items: items.data ?? [],
      };
    }),
  );

export const saveBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => businessWithHoursSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const {
        assertPanelAccess,
        assertRegionAllowed,
        assertRestaurantInScope,
        ensureBusinessVendorAccount,
      } = await import("./founder.server");
      const { audited } = await import("./audit.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      const {
        id,
        coverImage,
        is_featured: isFeatured,
        whatsapp_order_alerts: whatsappAlerts,
        ...values
      } = data;
      // Öne çıkarma yalnız kurucunun kararı: bölge yöneticisi gönderse de yok
      // sayılır; gönderilmezse mevcut değer korunur.
      const featuredPatch =
        access.isOwner && isFeatured !== undefined ? { is_featured: isFeatured } : {};
      const whatsappPatch =
        access.isOwner && whatsappAlerts !== undefined
          ? { whatsapp_order_alerts: whatsappAlerts }
          : {};
      // WhatsApp sabit hatta mesaj iletmez: bildirim açıksa numara cep olmalı.
      if (whatsappAlerts === true && access.isOwner && !isTurkishMobile(values.contact_phone)) {
        throw new Error(WHATSAPP_MOBILE_MESSAGE);
      }
      // İş yeri olmayan işletmede eski bir nokta kalmasın: müşteriyi yanlış
      // yere götürürdü. İlçe/şehir (hizmet bölgesi) korunur.
      if (values.mobile_service) {
        values.address = null;
        values.latitude = null;
        values.longitude = null;
        values.maps_url = null;
      }
      // Yerinde hizmette teslimat ücreti/min. sepet anlamsız; 0'a sabitlenir.
      if (values.onsite_only) {
        values.delivery_fee = 0;
        values.min_order = 0;
      }
      // Bölge yöneticisi yalnızca kendi bölgesindeki işletmeyi düzenleyebilir ve
      // yeni işletmeyi de yalnızca kendi bölgesine ekleyebilir.
      if (id) await assertRestaurantInScope(access, id);
      assertRegionAllowed(access, values.city, values.district);
      // Kimlik önceden üretilir ki yüklenen kapak görselinin depo yolu (restoran
      // klasörü) hem yeni hem mevcut işletmede tutarlı olsun.
      const businessId = id ?? crypto.randomUUID();
      // Kapak görseli yüklendiyse önce depoya koy, sonra cover_image_url'i
      // onunla değiştir. Yükleme service-role ile yapılır; kurucu/sayfa
      // yöneticisi işletme adına görsel ekleyebilsin diye business-images kovası.
      if (coverImage) {
        const { uploadRestaurantImage } = await import("./vendor-media.server");
        const uploaded = await uploadRestaurantImage({
          bucket: "business-images",
          restaurantId: businessId,
          ...coverImage,
        });
        values.cover_image_url = uploaded.url;
      }
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: id ? "business.update" : "business.create",
          entity: "restaurants",
          entityId: id ?? null,
          detail: { name: values.name, slug: values.slug, category: values.category },
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const createdBusiness = !id;
          // Yayın durumu (is_active) artık KURUCUNUN seçimidir; vendor
          // e-postasının doğrulanmasına bağlı değil. Vendor, e-postasını işletme
          // paneline ilk girişte doğrular (vendor.dashboard doğrulama ekranı).
          // Böylece geçici bir e-posta arızası işletmeyi yayına almayı engellemez.
          const { error } = id
            ? await supabaseAdmin
                .from("restaurants")
                .update({ ...values, ...featuredPatch, ...whatsappPatch })
                .eq("id", id)
            : await supabaseAdmin
                .from("restaurants")
                .insert({ ...values, ...featuredPatch, ...whatsappPatch, id: businessId });
          if (isSlugTaken(error)) {
            throw new Error(
              "Bu bağlantı adı başka bir işletmede kullanılıyor. Sonuna ilçe ekleyin (ör. taksi-cermik).",
            );
          }
          if (error) throw new Error(error.message);
          try {
            const vendor = await ensureBusinessVendorAccount({
              restaurantId: businessId,
              businessName: values.name,
              ownerName: values.contact_person,
              email: values.contact_email,
              phone: values.contact_phone,
            });
            return {
              ok: true,
              vendorLinked: true,
              verificationSent: vendor.verificationSent,
              emailVerified: vendor.emailVerified,
            };
          } catch (error) {
            if (createdBusiness) {
              await supabaseAdmin.from("restaurants").delete().eq("id", businessId);
            }
            throw error;
          }
        },
      );
    }),
  );

/**
 * Ana sayfa "Öne çıkanlar" şeridine işletme ekler/çıkarır (Bugün > Hızlı
 * işlemler > Öne çıkanlar). Yalnız kurucu: bölge yöneticisi öne çıkaramaz.
 * Formun tamamını göndermeden tek alanı değiştirir.
 */
export const setBusinessFeatured = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ id: z.string().uuid(), featured: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { audited } = await import("./audit.server");
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: data.featured ? "business.feature" : "business.unfeature",
          entity: "restaurants",
          entityId: data.id,
          detail: { featured: data.featured },
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: row, error } = await supabaseAdmin
            .from("restaurants")
            .update({ is_featured: data.featured })
            .eq("id", data.id)
            .select("id")
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (!row) throw new Error("İşletme bulunamadı.");
          return { ok: true, featured: data.featured };
        },
      );
    }),
  );

/**
 * İşletmeyi yayından kaldırır ya da (ikinci adımda) kalıcı olarak siler.
 *
 * YAŞANDI: panelde çöp kutusuna tek dokunuş, sipariş geçmişi olmayan
 * işletmeyi onaysız ve geri dönüşsüz siliyordu; "Asil Büfe" yanlışlıkla
 * böyle kayboldu (menüsü, görsel kayıtları ve sahip bağlantısıyla birlikte).
 *
 * Artık iki adım var:
 * - `mode: "hide"` (varsayılan): yalnızca yayından kaldırır (is_active =
 *   false). Müşteriler göremez, her şey yerinde kalır; düzenle → "Yayında"
 *   anahtarıyla geri alınır.
 * - `mode: "permanent"`: yalnızca ZATEN GİZLİ olan işletmede ve onay
 *   kutucuğu işaretlenmişse çalışır. Sipariş geçmişi olan işletme yine
 *   silinmez (orders ON DELETE RESTRICT; kayıtlar korunur).
 */
export const deleteBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        mode: z.enum(["hide", "permanent"]).default("hide"),
        confirmed: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertPanelAccess, assertRestaurantInScope } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    const access = await assertPanelAccess(
      context.supabase,
      context.userId,
      context.claims as never,
    );
    await assertRestaurantInScope(access, data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.mode === "hide") {
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "business.hide",
          entity: "restaurants",
          entityId: data.id,
        },
        async () => {
          const { error } = await supabaseAdmin
            .from("restaurants")
            .update({ is_active: false })
            .eq("id", data.id);
          if (error) throw new Error(error.message);
          return { ok: true, softHidden: true as const };
        },
      );
    }

    const { data: business, error: readError } = await supabaseAdmin
      .from("restaurants")
      .select("is_active")
      .eq("id", data.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!business) throw new Error("İşletme bulunamadı.");
    if (business.is_active) {
      throw new Error("Kalıcı silmeden önce işletmeyi yayından kaldırın.");
    }
    if (!data.confirmed) {
      throw new Error("Kalıcı silmek için onay kutucuğunu işaretleyin.");
    }

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "business.delete",
        entity: "restaurants",
        entityId: data.id,
      },
      async () => {
        const { error } = await supabaseAdmin.from("restaurants").delete().eq("id", data.id);
        if (error) {
          if (error.code === "23503") {
            // Engel olan tabloyu söyle: yalnız siparişler değil, iade talebi,
            // şikayet ve sipariş ücret kayıtları da silmeyi engelliyor.
            const { deleteBlockerMessage } = await import("./business-delete");
            throw new Error(deleteBlockerMessage(`${error.message} ${error.details ?? ""}`));
          }
          throw new Error(error.message);
        }
        return { ok: true, softHidden: false as const };
      },
    );
  });

/**
 * Gizli işletmeyi listeden tek dokunuşla yeniden yayınlar. Formun tamamını
 * göndermeden yalnız yayın durumunu değiştirir; yetki `deleteBusiness` ile aynı.
 */
export const publishBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, assertRestaurantInScope } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      await assertRestaurantInScope(access, data.id);
      const { audited } = await import("./audit.server");
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "business.publish",
          entity: "restaurants",
          entityId: data.id,
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: row, error } = await supabaseAdmin
            .from("restaurants")
            .update({ is_active: true })
            .eq("id", data.id)
            .select("id")
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (!row) throw new Error("İşletme bulunamadı.");
          return { ok: true as const };
        },
      );
    }),
  );

/**
 * İşletme başına kullanım: müşterinin Ara/WhatsApp dokunuşları ve iptal
 * edilmeyen siparişler. Yönlendirmeler raporu gibi yalnız kurucuya açıktır ve
 * aynı sayaç başlangıcını (CONTACT_COUNT_START) kullanır.
 */
export const getBusinessUsageCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { fetchAllPages } = await import("./paged-fetch");
      const { CONTACT_COUNT_START, isMissingContactEventsTable } = await import("./contact-events");
      const MAX_ROWS = 50_000;
      const [contacts, orders] = await Promise.all([
        fetchAllPages(
          async (from, to) => {
            const { data, error } = await supabaseAdmin
              .from("contact_events")
              .select("restaurant_id")
              .gte("created_at", CONTACT_COUNT_START)
              .order("id")
              .range(from, to);
            if (error) {
              if (isMissingContactEventsTable(error)) return [];
              throw new Error(error.message);
            }
            return data ?? [];
          },
          1000,
          MAX_ROWS,
        ),
        fetchAllPages(
          async (from, to) => {
            const { data, error } = await supabaseAdmin
              .from("orders")
              .select("restaurant_id")
              .gte("created_at", CONTACT_COUNT_START)
              .neq("status", "cancelled")
              .order("id")
              .range(from, to);
            if (error) throw new Error(error.message);
            return data ?? [];
          },
          1000,
          MAX_ROWS,
        ),
      ]);
      const counts: Record<string, number> = {};
      for (const row of [...contacts, ...orders]) {
        if (row.restaurant_id) counts[row.restaurant_id] = (counts[row.restaurant_id] ?? 0) + 1;
      }
      return counts;
    }),
  );

/**
 * İşletmeyi listede bir sıra yukarı/aşağı taşır (direction) veya doğrudan
 * belirli bir sıraya taşır (toIndex — basılı tutup sürükleme).
 *
 * Yetki: sahip her işletmeyi sıralar; sayfa yöneticisi yalnızca kendi
 * bölgesindeki işletmeleri. Sıra, kategori sıralamasıyla aynı mantıkta
 * kuruluyor (bkz. moveCategory): değerleri takas etmek yerine liste kararlı
 * ölçütle diziliyor, taşınan öğe bir kaydırılıyor ve herkese 0..n-1 arası
 * benzersiz `display_order` yazılıyor. Böylece "dokunmadığım işletme de oynadı"
 * durumu oluşmuyor.
 *
 * Elle sıra verilmemiş (display_order NULL) işletmeler, sıralananların ARDINDAN
 * puana göre dizilir; ilk taşımada o kapsamdaki herkese sıra yazıldığı için
 * liste kalıcı olarak kararlı hale gelir.
 */
export const moveRestaurant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        direction: z.enum(["up", "down"]).optional(),
        // Sürükle-bırak: hedef sıra doğrudan verilir (bkz. kurucu.tsx basılı
        // tutup kaydırma). direction ile toIndex karşılıklı dışlar.
        toIndex: z.number().int().min(0).optional(),
      })
      .refine((value) => (value.direction == null) !== (value.toIndex == null), {
        message: "direction veya toIndex gerekir",
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, accessAllowsRegion } = await import("./founder.server");
      const { logAudit } = await import("./audit.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: rows, error } = await supabaseAdmin
        .from("restaurants")
        .select("id, display_order, rating, name, city, district")
        .limit(1000);
      if (error) throw new Error(error.message);

      // Kapsam: sayfa yöneticisi yalnızca kendi bölgesini sıralar.
      const scoped = (rows ?? []).filter((row) =>
        accessAllowsRegion(access, row.city, row.district),
      );
      // Müşterinin gördüğü etkin sıra: elle sıra (NULL en sona), sonra puan, sonra ad.
      scoped.sort((a, b) => {
        const ao = a.display_order;
        const bo = b.display_order;
        if (ao != null && bo != null && ao !== bo) return ao - bo;
        if (ao != null && bo == null) return -1;
        if (ao == null && bo != null) return 1;
        const ar = Number(a.rating) || 0;
        const br = Number(b.rating) || 0;
        if (ar !== br) return br - ar;
        return String(a.name).localeCompare(String(b.name), "tr");
      });

      const index = scoped.findIndex((row) => row.id === data.id);
      if (index < 0) throw new Error("Forbidden: bu işletmeyi sıralayamazsınız");
      const targetIndex =
        data.toIndex != null
          ? Math.min(Math.max(data.toIndex, 0), scoped.length - 1)
          : data.direction === "up"
            ? index - 1
            : index + 1;
      if (targetIndex < 0 || targetIndex >= scoped.length) return { ok: true };

      const reordered = [...scoped];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, moved!);

      // Yalnızca sırası gerçekten değişen satırlar yazılıyor.
      const writes = reordered
        .map((row, order) => ({ row, order }))
        .filter(({ row, order }) => row.display_order !== order);
      const results = await Promise.all(
        writes.map(({ row, order }) =>
          supabaseAdmin.from("restaurants").update({ display_order: order }).eq("id", row.id),
        ),
      );
      const failure = results.find((result) => result.error)?.error;
      if (failure) throw new Error(failure.message);

      await logAudit({
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "restaurant.reorder",
        entity: "restaurants",
        entityId: data.id,
        status: "success",
        detail: {
          direction: data.direction ?? null,
          toIndex: data.toIndex ?? null,
          changed: writes.length,
        },
      });
      return { ok: true };
    }),
  );

/** Kurucu, gelen siparişin durumunu anlık olarak değiştirir. */
export const updateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum([
          "pending",
          "confirmed",
          "preparing",
          "on_the_way",
          "delivered",
          "cancelled",
        ]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, assertOrderInScope } = await import("./founder.server");
      const { audited } = await import("./audit.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      await assertOrderInScope(access, data.id);
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "order.status",
          entity: "orders",
          entityId: data.id,
          detail: { status: data.status },
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { ORDER_FINAL_STATUSES, ORDER_FINAL_MESSAGE, isOrderFinal, notInList } =
            await import("./record-finality");
          const { data: existing, error: existingError } = await supabaseAdmin
            .from("orders")
            .select("status")
            .eq("id", data.id)
            .maybeSingle();
          if (existingError) throw new Error(existingError.message);
          if (existing && isOrderFinal(existing.status)) throw new Error(ORDER_FINAL_MESSAGE);
          // Teslim edilmiş ya da iptal edilmiş sipariş yeniden açılamaz; koşul
          // güncellemenin içinde, eşzamanlı değişiklikte de geçerli.
          const { data: updated, error } = await supabaseAdmin
            .from("orders")
            .update({ status: data.status })
            .eq("id", data.id)
            .not("status", "in", notInList(ORDER_FINAL_STATUSES))
            .select("id, user_id, restaurants(name)")
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (existing && !updated) throw new Error(ORDER_FINAL_MESSAGE);
          if (updated) {
            const { notifyCustomerOfOrderStatus } = await import("./order-customer-alert.server");
            await notifyCustomerOfOrderStatus(updated, data.status);
          }
          return { ok: true };
        },
      );
    }),
  );

/** Ürünün bağlandığı kategori aynı işletmeye ait olmalı. */
async function assertCategoryBelongsTo(categoryId: string, restaurantId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("menu_categories")
    .select("restaurant_id")
    .eq("id", categoryId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.restaurant_id !== restaurantId) {
    throw new Error("Kategori bu işletmeye ait değil");
  }
}

export const saveMenuCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => menuCategorySchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertPanelAccess, assertRestaurantInScope, assertMenuRowInScope } =
      await import("./founder.server");
    const { audited } = await import("./audit.server");
    const access = await assertPanelAccess(
      context.supabase,
      context.userId,
      context.claims as never,
    );
    const { id, ...values } = data;
    await assertRestaurantInScope(access, values.restaurant_id);
    // Güncellemede mevcut kaydın işletmesi de yetki alanında olmalı; aksi halde
    // kendi işletmesinin kimliğini gönderen biri başka işletmenin kategorisini taşıyabilirdi.
    if (id) await assertMenuRowInScope(access, "menu_categories", id);
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: id ? "menu_category.update" : "menu_category.create",
        entity: "menu_categories",
        entityId: id ?? null,
        detail: { name: values.name, restaurant_id: values.restaurant_id },
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = id
          ? await supabaseAdmin.from("menu_categories").update(values).eq("id", id)
          : await supabaseAdmin.from("menu_categories").insert(values);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export const deleteMenuCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertPanelAccess, assertMenuRowInScope } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    const access = await assertPanelAccess(
      context.supabase,
      context.userId,
      context.claims as never,
    );
    await assertMenuRowInScope(access, "menu_categories", data.id);
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "menu_category.delete",
        entity: "menu_categories",
        entityId: data.id,
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("menu_categories").delete().eq("id", data.id);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export const saveMenuItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => menuItemSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertPanelAccess, assertRestaurantInScope, assertMenuRowInScope } =
      await import("./founder.server");
    const { audited } = await import("./audit.server");
    const access = await assertPanelAccess(
      context.supabase,
      context.userId,
      context.claims as never,
    );
    const { id, image, ...values } = data;
    await assertRestaurantInScope(access, values.restaurant_id);
    // Güncellemede mevcut ürünün işletmesi de yetki alanında olmalı.
    if (id) await assertMenuRowInScope(access, "menu_items", id);
    if (values.category_id) {
      await assertCategoryBelongsTo(values.category_id, values.restaurant_id);
    }
    // Fotoğraf yüklendiyse önce depoya koy, sonra image_url'i onunla değiştir.
    // Yükleme service-role ile yapılır; kurucu/sayfa yöneticisi işletme adına
    // görsel ekleyebilsin diye vendor'ın kendi kovası (product-images) kullanılır.
    if (image) {
      const { uploadRestaurantImage } = await import("./vendor-media.server");
      const uploaded = await uploadRestaurantImage({
        bucket: "product-images",
        restaurantId: values.restaurant_id,
        ...image,
      });
      values.image_url = uploaded.url;
    }
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: id ? "menu_item.update" : "menu_item.create",
        entity: "menu_items",
        entityId: id ?? null,
        detail: { name: values.name, price: values.price, restaurant_id: values.restaurant_id },
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = id
          ? await supabaseAdmin.from("menu_items").update(values).eq("id", id)
          : await supabaseAdmin.from("menu_items").insert(values);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export const deleteMenuItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertPanelAccess, assertMenuRowInScope } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    const access = await assertPanelAccess(
      context.supabase,
      context.userId,
      context.claims as never,
    );
    await assertMenuRowInScope(access, "menu_items", data.id);
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "menu_item.delete",
        entity: "menu_items",
        entityId: data.id,
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.from("menu_items").delete().eq("id", data.id);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Kullanıcılar ve profiller sonuna kadar sayfalanır: tek istek en fazla
    // 1000 profil satırı döndürür, fazlasının adı ve telefonu görünmezdi.
    const { listAllAuthUsers, listAllProfileContacts } = await import("./admin-users.server");
    // Dört okuma birbirini beklemez.
    const [allUsers, profiles, roleRows, assignmentRows] = await Promise.all([
      listAllAuthUsers(),
      listAllProfileContacts(),
      supabaseAdmin.from("user_roles").select("user_id, role"),
      supabaseAdmin.from("vendor_assignments").select("user_id, restaurant_id"),
    ]);
    const { data: roles, error: rolesError } = roleRows;
    if (rolesError) throw new Error(rolesError.message);
    const { data: assignments, error: assignError } = assignmentRows;
    if (assignError) throw new Error(assignError.message);

    const phoneByUser = new Map(profiles.map((row) => [row.id, row.phone]));
    const fullNameByUser = new Map(profiles.map((row) => [row.id, row.full_name]));
    const rolesByUser = new Map<string, string[]>();
    for (const row of roles ?? []) {
      const bucket = rolesByUser.get(row.user_id);
      if (bucket) bucket.push(row.role);
      else rolesByUser.set(row.user_id, [row.role]);
    }
    const restaurantIdByUser = new Map<string, string>();
    for (const row of assignments ?? []) {
      if (!restaurantIdByUser.has(row.user_id))
        restaurantIdByUser.set(row.user_id, row.restaurant_id);
    }

    return allUsers.map((user) => ({
      id: user.id,
      email: user.email ?? "—",
      full_name: fullNameByUser.get(user.id) ?? null,
      phone: phoneByUser.get(user.id) ?? null,
      created_at: user.created_at,
      roles: rolesByUser.get(user.id) ?? [],
      vendorRestaurantId: restaurantIdByUser.get(user.id) ?? null,
    }));
  });

/** Kurucu, bir kullanıcıyı tek bir işletmeye atar veya atamasını kaldırır. */
export const setVendorAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        restaurantId: z.string().uuid().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: data.restaurantId ? "vendor.assign" : "vendor.unassign",
        entity: "vendor_assignments",
        entityId: data.userId,
        detail: { restaurant_id: data.restaurantId },
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (!data.restaurantId) {
          const { error } = await supabaseAdmin
            .from("vendor_assignments")
            .delete()
            .eq("user_id", data.userId);
          if (error) throw new Error(error.message);
          await supabaseAdmin
            .from("user_roles")
            .delete()
            .eq("user_id", data.userId)
            .eq("role", "vendor");
          return { ok: true };
        }

        // Kurucu ataması kullanıcının tek işletmesini belirler (önceki davranış).
        const { error: clearError } = await supabaseAdmin
          .from("vendor_assignments")
          .delete()
          .eq("user_id", data.userId)
          .neq("restaurant_id", data.restaurantId);
        if (clearError) throw new Error(clearError.message);
        const { error } = await supabaseAdmin
          .from("vendor_assignments")
          .upsert(
            { user_id: data.userId, restaurant_id: data.restaurantId, is_selected: true },
            { onConflict: "user_id,restaurant_id" },
          );
        if (error) throw new Error(error.message);
        const { error: roleError } = await supabaseAdmin
          .from("user_roles")
          .upsert({ user_id: data.userId, role: "vendor" }, { onConflict: "user_id,role" });
        if (roleError) throw new Error(roleError.message);
        return { ok: true };
      },
    );
  });

export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        role: z.enum(["admin", "user", "founder", "vendor"]),
        grant: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    if (data.role === "founder" && !data.grant && data.userId === context.userId) {
      throw new Error("Kendi sayfa yöneticisi yetkinizi kaldıramazsınız");
    }

    // Ana hesap sahibinin (founder) kimliği yalnızca kendisi tarafından
    // değiştirilebilir; devredilen yetkiler bu hesaba dokunamaz.
    const { isOwnerAccount } = await import("./founder.server");
    if (data.userId !== context.userId && (await isOwnerAccount(data.userId))) {
      throw new Error("Ana hesap sahibinin yetkileri değiştirilemez");
    }

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: data.grant ? "role.grant" : "role.revoke",
        entity: "user_roles",
        entityId: data.userId,
        detail: { role: data.role },
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = data.grant
          ? await supabaseAdmin
              .from("user_roles")
              .upsert({ user_id: data.userId, role: data.role }, { onConflict: "user_id,role" })
          : await supabaseAdmin
              .from("user_roles")
              .delete()
              .eq("user_id", data.userId)
              .eq("role", data.role);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

/** Kurucu, yeni bir yetkili hesap oluşturur ve seçilen rolü atar. */
export const createStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        email: z.string().trim().email().max(200),
        password: z.string().min(8).max(72),
        phone: z
          .string()
          .trim()
          .min(10, "Telefon numarası en az 10 haneli olmalı")
          .max(20)
          .regex(/^[0-9+()\s-]+$/, "Telefon numarası geçersiz"),
        fullName: z.string().trim().max(120).optional(),
        role: z.enum(["admin", "founder", "user", "vendor"]),
        verifyEmail: z.boolean().optional().default(true),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "user.create",
        entity: "auth.users",
        detail: { email: data.email, role: data.role, verifyEmail: data.verifyEmail },
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { normalizePhone } = await import("./vendor-auth.server");
        const phone = normalizePhone(data.phone);
        if (phone.length < 10) throw new Error("Telefon numarası en az 10 haneli olmalı");

        // PostgREST'in varsayılan satır sınırı 1000; açıkça yüksek bir sınır
        // vermeden bu sorgu sessizce eksik tarardı ve büyük kullanıcı
        // sayılarında tekillik kontrolü güvenilmez hale gelirdi.
        const { data: existing, error: existingError } = await supabaseAdmin
          .from("profiles")
          .select("id, phone")
          .not("phone", "is", null)
          .limit(20_000);
        if (existingError) throw new Error(existingError.message);
        if ((existing ?? []).some((row) => row.phone && normalizePhone(row.phone) === phone)) {
          throw new Error("Bu telefon numarası başka bir hesapta kayıtlı");
        }

        const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
          email: data.email,
          password: data.password,
          email_confirm: !data.verifyEmail,
          user_metadata: { full_name: data.fullName ?? "", phone },
        });
        if (error) throw new Error(error.message);
        const newId = created.user?.id;
        if (!newId) throw new Error("Kullanıcı oluşturulamadı");

        try {
          const { error: profileError } = await supabaseAdmin
            .from("profiles")
            .upsert(
              { id: newId, phone, full_name: data.fullName?.trim() || null },
              { onConflict: "id" },
            );
          if (profileError) throw new Error(profileError.message);

          const { error: roleError } = await supabaseAdmin
            .from("user_roles")
            .upsert({ user_id: newId, role: data.role }, { onConflict: "user_id,role" });
          if (roleError) throw new Error(roleError.message);

          let verificationSent = false;
          if (data.verifyEmail) {
            const { sendSixDigitOtp, hashEmail, EMAIL_SEND_FAILED_MESSAGE, clearGuard } =
              await import("./otp.server");
            const sent = await sendSixDigitOtp(data.email, "signup");
            if (!sent.ok) {
              console.error("[staff-signup] doğrulama e-postası gönderilemedi", {
                emailHash: hashEmail(data.email),
                role: data.role,
                message: sent.error,
              });
              await supabaseAdmin.from("user_roles").delete().eq("user_id", newId);
              await supabaseAdmin.from("profiles").delete().eq("id", newId);
              await supabaseAdmin.auth.admin.deleteUser(newId);
              await clearGuard(data.email);
              throw new Error(EMAIL_SEND_FAILED_MESSAGE);
            }
            verificationSent = true;
          }
          return { ok: true, userId: newId, verificationSent };
        } catch (error) {
          if (error instanceof Error && error.message.includes("Doğrulama e-postası")) throw error;
          await supabaseAdmin.auth.admin.deleteUser(newId).catch(() => undefined);
          throw error;
        }
      },
    );
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    if (data.userId === context.userId) throw new Error("Kendi hesabınızı silemezsiniz");
    const { isOwnerAccount } = await import("./founder.server");
    if (await isOwnerAccount(data.userId)) {
      throw new Error("Ana hesap sahibinin hesabı silinemez");
    }

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "user.delete",
        entity: "auth.users",
        entityId: data.userId,
      },
      async () => {
        const { anonymizeUserOrders } = await import("./founder.server");
        await anonymizeUserOrders(data.userId);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

/** Kurucu, bekleyen tüm hesap silme taleplerini (en yeniden eskiye) görür. */
export const listDeletionRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    const { data, error } = await context.supabase
      .from("account_deletion_requests")
      .select("id, user_id, email, phone, reason, status, founder_note, reviewed_at, created_at")
      .order("status", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/**
 * Kurucu bir hesap silme talebini onaylar (hesabı gerçekten siler) veya
 * reddeder. Onaydan önce talebin hâlâ beklemede olduğu tekrar doğrulanır;
 * kurucu kendi talebini onaylayamaz.
 */
export const reviewDeletionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
        action: z.enum(["approve", "reject"]),
        note: z.string().trim().max(500).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    const { data: request, error: requestError } = await context.supabase
      .from("account_deletion_requests")
      .select("id, user_id, email, reason, status")
      .eq("id", data.requestId)
      .maybeSingle();
    if (requestError) throw new Error(requestError.message);
    if (!request) throw new Error("Talep bulunamadı");
    if (request.status !== "pending") throw new Error("Bu talep zaten işleme alınmış");
    if (request.user_id === context.userId) {
      throw new Error("Kendi hesap silme talebinizi işleme alamazsınız");
    }

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: data.action === "approve" ? "account_deletion.approve" : "account_deletion.reject",
        entity: "account_deletion_requests",
        entityId: request.id,
        detail: { targetUserId: request.user_id, email: request.email, reason: request.reason },
      },
      async () => {
        if (data.action === "reject") {
          const { error } = await context.supabase
            .from("account_deletion_requests")
            .update({
              status: "rejected",
              founder_note: data.note ?? null,
              reviewed_by: context.userId,
              reviewed_at: new Date().toISOString(),
            })
            .eq("id", request.id)
            .eq("status", "pending");
          if (error) throw new Error(error.message);
          return { ok: true, deleted: false };
        }

        // Onay: ÖNCE hesap gerçekten silinir, talep yalnızca BAŞARILI silme
        // sonrasında 'approved' işaretlenir.
        //
        // YAŞANDI: sıra eskiden tersti — talep önce 'approved'/completed_at
        // ile işaretleniyor, SONRA silme deneniyordu. Silme bir FK kusuru
        // yüzünden başarısız olunca (bkz. 20261128230000_fix_user_deletion_fk_blockers
        // migration'ı) talep kalıcı olarak "onaylanmış" görünüyor ama hesap
        // hâlâ duruyordu; yalnızca 'pending' talepler işleme alınabildiği
        // için tekrar denemenin hiçbir yolu kalmıyordu — kurucu "müdahale
        // edemiyorum" durumunda kalıyordu. Artık silme başarısız olursa talep
        // 'pending' kalır, "Onayla" güvenle tekrar denenebilir.
        const { anonymizeUserOrders } = await import("./founder.server");
        await anonymizeUserOrders(request.user_id);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(request.user_id);
        if (deleteError) throw new Error(deleteError.message);

        // Hesap silindi; auth.users ON DELETE CASCADE ile bu talep satırını
        // da genelde kaldırır. Yine de kısa bir an için satır kalabileceğinden
        // işaretlemeyi dener — bulunamazsa (zaten kaskadla silinmişse) ya da
        // bu adım başarısız olursa, asıl kritik işlem (hesabın silinmesi)
        // zaten tamamlandığı için hata fırlatılmaz.
        const { error: markError } = await context.supabase
          .from("account_deletion_requests")
          .update({
            status: "approved",
            founder_note: data.note ?? null,
            reviewed_by: context.userId,
            reviewed_at: new Date().toISOString(),
            retention_basis:
              "Sipariş ve fatura kayıtları vergi/ticaret mevzuatındaki saklama süresi boyunca kimliksizleştirilmiş olarak tutulur.",
            anonymized_fields: ["recipient_name", "phone", "street", "directions", "note"],
            retained_fields: ["order_id", "total", "created_at", "restaurant_id"],
            completed_at: new Date().toISOString(),
          })
          .eq("id", request.id)
          .eq("status", "pending");
        if (markError) {
          console.error("[account-deletion] onay notu yazılamadı (hesap zaten silindi)", {
            message: markError.message,
          });
        }
        return { ok: true, deleted: true };
      },
    );
  });

/**
 * Panelin üstündeki özet kutusu.
 *
 * Amacı sayı göstermek değil, harekete geçirmek. Açılış günü şunu gördük:
 * uygulama mağazada yayında ama beş işletmenin üçünün vitrini boş ve üçünün
 * hiçbir cihazı bildirime kayıtlı değil — yani oraya düşen sipariş kimseye
 * ulaşmaz. Bu iki sayı kurucunun her panel açışında gözüne çarpsın diye
 * burada; geri kalanı bağlam.
 *
 * Yalnızca sahip görebilir: toplam kullanıcı ve cihaz sayısı hesap geneli
 * bilgidir, bölge yöneticisinin yetkisi kendi bölgesiyle sınırlı.
 */
export const getFounderOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { istanbulDayStart } = await import("./founder-today");
    const todayStart = istanbulDayStart(new Date()).toISOString();
    const OPEN_STATUSES = ["pending", "confirmed", "preparing", "on_the_way"] as const;

    /** Sayım sorgusu satır çekmez; büyüyen tablolarda tek maliyet count. */
    async function countOf(
      build: () => { then: PromiseLike<{ count: number | null; error: unknown }>["then"] },
    ): Promise<number> {
      const { count, error } = await (build() as unknown as Promise<{
        count: number | null;
        error: { message: string } | null;
      }>);
      if (error) throw new Error(error.message);
      return count ?? 0;
    }

    const [
      userTotal,
      userRecent,
      orderTotal,
      orderRecent,
      orderOpen,
      pendingApplications,
      pendingDeletions,
      userToday,
      orderToday,
      openErrors,
      restaurantRows,
      lastOrderRow,
    ] = await Promise.all([
      countOf(() => supabaseAdmin.from("profiles").select("id", { count: "exact", head: true })),
      countOf(() =>
        supabaseAdmin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .gte("created_at", since),
      ),
      countOf(() => supabaseAdmin.from("orders").select("id", { count: "exact", head: true })),
      countOf(() =>
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .gte("created_at", since),
      ),
      countOf(() =>
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .in("status", OPEN_STATUSES),
      ),
      countOf(() =>
        supabaseAdmin
          .from("business_applications")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
      ),
      countOf(() =>
        supabaseAdmin
          .from("account_deletion_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
      ),
      // "Bugün" ekranı: İstanbul gününün başından beri.
      countOf(() =>
        supabaseAdmin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .gte("created_at", todayStart),
      ),
      countOf(() =>
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .gte("created_at", todayStart),
      ),
      countOf(() =>
        supabaseAdmin
          .from("app_errors")
          .select("id", { count: "exact", head: true })
          .eq("resolved", false),
      ),
      // Satırlar çekilir ki "hangi işletme" sorusu da cevaplansın. Vitrin
      // durumu aynı sorguda: her işletmenin satıştaki en çok bir ürünü.
      supabaseAdmin
        .from("restaurants")
        .select("id, name, contact_phone, menu_items(id)")
        .eq("is_active", true)
        .eq("menu_items.is_available", true)
        .limit(1, { referencedTable: "menu_items" }),
      supabaseAdmin
        .from("orders")
        .select("created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    for (const row of [restaurantRows, lastOrderRow]) {
      if (row.error) throw new Error(row.error.message);
    }

    const { toWhatsAppId } = await import("./whatsapp");

    const active = restaurantRows.data ?? [];
    const emptyCatalog = active.filter((row) => row.menu_items.length === 0);
    // WhatsApp'tan doğrudan sipariş (8 Aralık 2026): cep numarası olan
    // işletmeye sipariş müşterinin kendi WhatsApp'ından gider; 0850 bildirim
    // ayarı bunu etkilemez. Cep numarası olmayan işletmeye WhatsApp'tan
    // sipariş gidemez, siparişi uygulamadan alınır.
    const withoutWhatsApp = active.filter((row) => !toWhatsAppId(row.contact_phone));

    return {
      users: { total: userTotal, recent: userRecent },
      businesses: {
        active: active.length,
        emptyCatalog: emptyCatalog.map((row) => row.name),
        whatsapp: active.length - withoutWhatsApp.length,
        withoutWhatsApp: withoutWhatsApp.map((row) => row.name),
      },
      orders: {
        total: orderTotal,
        recent: orderRecent,
        open: orderOpen,
        lastAt: lastOrderRow.data?.created_at ?? null,
      },
      queue: { applications: pendingApplications, deletions: pendingDeletions, errors: openErrors },
      today: { users: userToday, orders: orderToday },
    };
  });

/**
 * Bölge yöneticisinin "Bugün" özeti. Kapsam istemciden alınmaz: yetkili
 * bölgeler oturumdan, sunucuda okunur (`assertPanelAccess`).
 */
export const getRegionOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertPanelAccess } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      const { loadRegionOverview } = await import("./region-overview.server");
      return loadRegionOverview(access);
    }),
  );
