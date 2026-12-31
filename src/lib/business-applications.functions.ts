import { createServerFn } from "@tanstack/react-start";
import { PHONE_FORMAT_MESSAGE, isTurkishMobile, normalizePhone } from "./phone";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkFullName } from "@/lib/name-validation";
import { runServerFn } from "./public-error";
import { normalizeSellerIdentity, sellerIdentitySchema } from "./seller-identity";
import { checkApplicationRegion, regionErrorMessage } from "./application-region";
import { assertOfficialRegionMatches } from "./official-region";
import { assertCanReviewApplication } from "./application-review";
import { isSlugTaken, slugCandidates } from "./business-slug";

/**
 * Başvuru formunda kurucu panelindeki işletme alanlarının TÜMÜ zorunludur:
 * kurucu incelemesi eksik bilgiyle yapılmasın diye nullable alanlar da istenir.
 * Tek istisna resmî satıcı bilgileri (`seller`): vergi kaydı olan işletme
 * doldurur, olmayan boş bırakıp başvurur; onayda işletmeye kopyalanır.
 */
export const applicationSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(2, "Bağlantı adı en az 2 karakter olmalı")
      .max(60, "Bağlantı adı en fazla 60 karakter olabilir")
      .regex(/^[a-z0-9-]+$/, "Sadece küçük harf, rakam ve tire"),
    name: z
      .string()
      .trim()
      .min(2, "İşletme adı en az 2 karakter olmalı")
      .max(80, "İşletme adı en fazla 80 karakter olabilir"),
    tagline: z
      .string()
      .trim()
      .min(2, "Kısa tanıtım girin")
      .max(160, "Kısa tanıtım en fazla 160 karakter olabilir"),
    category: z
      .string()
      .trim()
      .min(2, "Alt tür girin")
      .max(40, "Alt tür en fazla 40 karakter olabilir"),
    sector: z
      .string()
      .trim()
      .min(2, "Kategori seçin")
      .max(40, "Kategori değeri en fazla 40 karakter olabilir")
      .regex(/^[a-z0-9-]+$/, "Sadece küçük harf, rakam ve tire"),
    cuisines: z.array(z.string().trim().max(30)).max(8).default([]),
    // Sayı alanlarında tip hatası mesajı açıkça yazılıyor: Zod'un varsayılanı
    // "Expected number, received nan" — İngilizce ve hangi alandan bahsettiğini
    // söylemiyor. İstemci zaten önceden doğruluyor; bu, o doğrulama atlanırsa
    // kullanıcının gördüğü son savunma.
    delivery_minutes: z.number("Teslimat süresini sayı olarak girin").int().min(0).max(600),
    delivery_fee: z.number("Teslimat ücretini sayı olarak girin").min(0).max(10000),
    min_order: z.number("Min. sepet tutarını sayı olarak girin").min(0).max(100000),
    // Yerinde hizmet: işletme dışarıya sipariş/teslimat yapmıyor (oto yıkama,
    // kuaför, usta vb.). Teslimat ücreti ve min. sepet 0'a sabitlenir
    // (aşağıdaki transform), müşteri tarafında sipariş akışı tamamen gizlenir.
    onsite_only: z.boolean().default(false),
    cover_image_url: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .default(null)
      .refine(
        (value) => !value || /^https?:\/\//i.test(value),
        "Geçerli bir görsel bağlantısı girin",
      ),
    // "İş yerim yok" (gezici hizmet): açık adres ve harita konumu istenmez.
    // Aşağıdaki superRefine iş yeri olan başvuruda ikisini de zorunlu tutar.
    mobile_service: z.boolean().default(false),
    address: z
      .string()
      .trim()
      .max(240, "Adres en fazla 240 karakter olabilir")
      .nullable()
      .default(null),
    district: z.string().trim().min(2, "İlçe girin").max(80, "İlçe en fazla 80 karakter olabilir"),
    city: z.string().trim().min(2, "İl girin").max(80, "İl en fazla 80 karakter olabilir"),
    latitude: z.number("Enlemi sayı olarak girin").min(-90).max(90).nullable().default(null),
    longitude: z.number("Boylamı sayı olarak girin").min(-180).max(180).nullable().default(null),
    maps_url: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .default(null)
      .refine((value) => !value || /^https?:\/\//i.test(value), "Geçerli bir bağlantı girin"),
    contact_email: z
      .string()
      .trim()
      .max(160, "E-posta en fazla 160 karakter olabilir")
      .email("Geçerli bir e-posta girin")
      .transform((value) => value.toLowerCase()),
    contact_phone: z
      .string()
      .trim()
      .max(30, "Telefon numarası en fazla 30 karakter olabilir")
      .refine((value) => normalizePhone(value) !== null, PHONE_FORMAT_MESSAGE),
    contact_person: z
      .string()
      .trim()
      .min(2, "Yetkili ad soyad girin")
      .max(120, "Yetkili adı en fazla 120 karakter olabilir")
      .superRefine((value, ctx) => {
        const result = checkFullName(value);
        if (!result.ok) ctx.addIssue({ code: "custom", message: result.reason });
      }),
    opens_at: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}$/, "Açılış saatini SS:DD biçiminde girin"),
    closes_at: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}$/, "Kapanış saatini SS:DD biçiminde girin"),
    is_open_manual: z.boolean(),
    seller: sellerIdentitySchema.nullable().default(null),
  })
  .superRefine((value, ctx) => {
    if (value.mobile_service) return;
    if (!value.address || value.address.length < 5) {
      ctx.addIssue({ code: "custom", path: ["address"], message: "Açık adres girin" });
    }
    if (value.latitude === null || value.longitude === null) {
      ctx.addIssue({
        code: "custom",
        path: ["latitude"],
        message: "Haritadan işletmenizin konumunu işaretleyin",
      });
    }
  })
  // İş yeri yoksa konum bilgisi hiç kaydedilmez: yanlış bir nokta müşteriyi
  // alakasız yere götürürdü.
  .transform((value) =>
    value.mobile_service
      ? { ...value, address: null, latitude: null, longitude: null, maps_url: null }
      : value,
  )
  // Yerinde hizmette teslimat ücreti/min. sepet anlamsız; 0'a sabitlenir.
  .transform((value) => (value.onsite_only ? { ...value, delivery_fee: 0, min_order: 0 } : value));

const APPLICATION_COLUMNS =
  "id, applicant_user_id, status, founder_note, reviewed_at, created_at, slug, name, tagline, category, sector, cuisines, delivery_minutes, delivery_fee, min_order, cover_image_url, mobile_service, onsite_only, address, district, city, latitude, longitude, maps_url, contact_email, contact_phone, contact_person, opens_at, closes_at, is_open_manual, legal_entity_type, legal_name, tax_office, mersis_no";

/** Telefon başka bir işletmede ya da bekleyen başka bir başvuruda varsa reddeder. */
async function assertBusinessPhoneAvailable(phone: string, ignoreApplicationId: string | null) {
  const { isPhoneTaken, DUPLICATE_BUSINESS_PHONE_ERROR } = await import("./business-phone");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [restaurants, applications] = await Promise.all([
    supabaseAdmin.from("restaurants").select("contact_phone"),
    supabaseAdmin.from("business_applications").select("id, contact_phone").eq("status", "pending"),
  ]);
  if (restaurants.error) throw new Error(restaurants.error.message);
  if (applications.error) throw new Error(applications.error.message);
  const phones = [
    ...(restaurants.data ?? []).map((row) => row.contact_phone),
    ...(applications.data ?? [])
      .filter((row) => row.id !== ignoreApplicationId)
      .map((row) => row.contact_phone),
  ];
  if (isPhoneTaken(phone, phones)) throw new Error(DUPLICATE_BUSINESS_PHONE_ERROR);
}

async function applicantPhoneVerification(
  applicantUserId: string,
  contactPhone: string,
): Promise<{ phone_verified_number?: string; phone_verified_at?: string }> {
  const phone = normalizePhone(contactPhone);
  if (!phone || !/^905\d{9}$/.test(phone)) return {};
  try {
    const { isPhoneVerifiedForUser } = await import("./phone-verification.server");
    if (await isPhoneVerifiedForUser(applicantUserId, phone)) {
      return { phone_verified_number: phone, phone_verified_at: new Date().toISOString() };
    }
  } catch {
    // Doğrulama kaydı okunamazsa işletme panelde bir kez doğrular.
  }
  return {};
}

/** Giriş yapmış kullanıcı kendi işletme başvurusunu oluşturur. */
export const submitBusinessApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => applicationSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVerifiedEmail } = await import("./otp.server");
      await assertVerifiedEmail(context.userId);

      const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
      await enforceSensitiveRateLimit("business-application-submit", 10, 60 * 60 * 1000);
      // Zorunluluk açıksa iletişim telefonu WhatsApp koduyla doğrulanmış olmalı.
      // Kopya kontrolünden ÖNCE: "bu numara kayıtlı" cevabı yalnız numaranın
      // sahibine dönsün, başkasının numarası yoklanamasın.
      const { assertApplicationPhoneVerified } = await import("./phone-verification.server");
      await assertApplicationPhoneVerified(context.userId, data.contact_phone);
      // Aynı hesaptan birden fazla işletme başvurusu yapılabilir; tek koşul her
      // işletmenin telefonunun farklı olması.
      await assertBusinessPhoneAvailable(data.contact_phone, null);

      // İl/ilçe tanımlı bir hizmet bölgesi olmalı; bölgenin tek yazımıyla saklanır.
      const { data: areaRows } = await context.supabase
        .from("service_areas")
        .select("city, district")
        .eq("is_active", true);
      const region = checkApplicationRegion(areaRows ?? [], data.city, data.district);
      if (!region.ok) throw new Error(regionErrorMessage(region.errors));
      // Konum bazlı başvuru: yalnız resmî ilçe sınırı (kayıtlı kopya, yoksa
      // canlı MİDAS) kanıttır. Doğrulanamazsa başvuru kabul edilmez (sahibin kararı).
      if (!data.mobile_service && data.latitude !== null && data.longitude !== null) {
        const { lookupOfficialRegion } = await import("./official-region.server");
        const officialRegion = await lookupOfficialRegion(data.latitude, data.longitude);
        assertOfficialRegionMatches(officialRegion, region);
      }

      const { seller, ...fields } = data;
      const identity = seller ? normalizeSellerIdentity(seller) : null;
      const { error } = await context.supabase.from("business_applications").insert({
        ...fields,
        city: region.city,
        district: region.district,
        ...(identity ?? {}),
        applicant_user_id: context.userId,
        status: "pending",
      });
      if (error) throw new Error(error.message);

      // Yetkililere anlık bildirim (kurucu + ilçenin bölge yöneticisi).
      // Başvuru kaydedildi; bildirim hatası başvuruyu bozmaz.
      const { notifyStaffOfNewApplication } = await import("./staff-push.server");
      await notifyStaffOfNewApplication({
        businessName: fields.name,
        city: region.city,
        district: region.district,
      });

      return { ok: true };
    }),
  );

/** Başvuru sahibinin kendi başvuru geçmişi. */
export const listMyBusinessApplications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { data, error } = await context.supabase
        .from("business_applications")
        .select(APPLICATION_COLUMNS)
        .eq("applicant_user_id", context.userId)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    }),
  );

/** Kurucu tüm başvuruları görür. */
export const listBusinessApplications = createServerFn({ method: "GET" })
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
      const { data, error } = await supabaseAdmin
        .from("business_applications")
        .select(APPLICATION_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      // Bölge yöneticisi yalnızca kendi bölgesine yapılan başvuruları görür.
      return (data ?? []).filter((row) => accessAllowsRegion(access, row.city, row.district));
    }),
  );

/** Kurucu başvuruyu onaylar (gerçek işletme + vendor hesabı) veya reddeder. */
export const reviewBusinessApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["approve", "reject"]),
        note: z.string().trim().max(500).nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, assertRegionAllowed, ensureBusinessVendorAccount } =
        await import("./founder.server");
      const { audited } = await import("./audit.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const { data: application, error: readError } = await supabaseAdmin
        .from("business_applications")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      if (readError) throw new Error(readError.message);
      if (!application) throw new Error("Başvuru bulunamadı");
      if (application.status !== "pending") throw new Error("Bu başvuru zaten sonuçlandırılmış");
      // Bölge yöneticisi yalnızca kendi bölgesine yapılan başvuruyu sonuçlandırabilir.
      assertRegionAllowed(access, application.city, application.district);
      // Hiçbir yetkili kendi başvurusunu sonuçlandıramaz (bağımsız inceleme).
      assertCanReviewApplication({
        reviewerId: context.userId,
        reviewerEmail: (context.claims as { email?: string } | null)?.email ?? null,
        applicantUserId: application.applicant_user_id,
        contactEmail: application.contact_email,
      });
      if (data.action === "approve") {
        await assertBusinessPhoneAvailable(application.contact_phone, application.id);
      }

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: data.action === "approve" ? "application.approve" : "application.reject",
          entity: "business_applications",
          entityId: data.id,
          detail: { name: application.name, slug: application.slug },
        },
        async () => {
          if (data.action === "reject") {
            const { error } = await supabaseAdmin
              .from("business_applications")
              .update({
                status: "rejected",
                founder_note: data.note,
                reviewed_by: context.userId,
                reviewed_at: new Date().toISOString(),
              })
              .eq("id", data.id);
            if (error) throw new Error(error.message);
            return { ok: true, approved: false as const };
          }

          const businessId = crypto.randomUUID();
          // Başvuran iletişim telefonunu WhatsApp'tan doğruladıysa işletme
          // paneline girerken tekrar sorulmaz.
          const phoneVerification = await applicantPhoneVerification(
            application.applicant_user_id,
            application.contact_phone,
          );
          const row = {
            ...phoneVerification,
            id: businessId,
            name: application.name,
            tagline: application.tagline,
            category: application.category,
            sector: application.sector,
            cuisines: application.cuisines,
            delivery_minutes: application.delivery_minutes,
            delivery_fee: application.delivery_fee,
            min_order: application.min_order,
            cover_image_url: application.cover_image_url,
            mobile_service: application.mobile_service,
            onsite_only: application.onsite_only,
            address: application.address,
            district: application.district,
            city: application.city,
            latitude: application.latitude,
            longitude: application.longitude,
            maps_url: application.maps_url,
            contact_email: application.contact_email,
            contact_phone: application.contact_phone,
            contact_person: application.contact_person,
            opens_at: application.opens_at,
            closes_at: application.closes_at,
            is_open_manual: application.is_open_manual,
            // Başvuruda girilen resmî satıcı bilgileri (isteğe bağlı).
            legal_entity_type: application.legal_entity_type,
            legal_name: application.legal_name,
            tax_office: application.tax_office,
            tax_no: application.tax_no,
            mersis_no: application.mersis_no,
            // Başvuruyla gelen işletmede 0850 sipariş bildirimi baştan açık
            // (sahibin kararı); WhatsApp sabit hatta çalışmadığı için numara
            // cep değilse kapalı kalır.
            whatsapp_order_alerts: isTurkishMobile(application.contact_phone),
            // Yönetici onayı yayına almak için yeterli; başka ön koşul yok.
            is_active: true,
          };
          // Başka bir ilçede aynı adlı işletme varsa adrese ilçe eklenir.
          let insertError: { code?: string; message: string } | null = null;
          for (const slug of slugCandidates(application.slug, application.district)) {
            ({ error: insertError } = await supabaseAdmin
              .from("restaurants")
              .insert({ ...row, slug }));
            if (!isSlugTaken(insertError)) break;
          }
          if (insertError) throw new Error(insertError.message);

          try {
            const vendor = await ensureBusinessVendorAccount({
              restaurantId: businessId,
              businessName: application.name,
              ownerName: application.contact_person,
              email: application.contact_email,
              phone: application.contact_phone,
            });

            const { error: statusError } = await supabaseAdmin
              .from("business_applications")
              .update({
                status: "approved",
                founder_note: data.note,
                reviewed_by: context.userId,
                reviewed_at: new Date().toISOString(),
              })
              .eq("id", data.id);
            if (statusError) throw new Error(statusError.message);

            return {
              ok: true,
              approved: true as const,
              restaurantId: businessId,
              verificationSent: vendor.verificationSent,
              emailVerified: vendor.emailVerified,
            };
          } catch (error) {
            // Vendor hesabı açılamazsa yeni eklenen işletme satırı sahipsiz kalmasın.
            await supabaseAdmin.from("restaurants").delete().eq("id", businessId);
            throw error;
          }
        },
      );
    }),
  );
