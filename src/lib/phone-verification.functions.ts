import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";
import { formatPhoneDisplay, normalizePhone } from "./phone";
import { maskPhoneForDisplay, PHONE_NOT_MOBILE_MESSAGE } from "./phone-verification";

const purposeSchema = z.enum(["order", "vendor", "application"]);
const phoneSchema = z.string().trim().min(7).max(25);

/**
 * İşletme amacıyla kod yalnız işletmenin kayıtlı iletişim numarasına
 * gönderilir/doğrulanır: panel kapısı başka bir numarayla aşılamasın.
 */
async function vendorRestaurantForPhone(
  context: { supabase: SupabaseClient<Database>; userId: string },
  rawPhone: string,
): Promise<{ restaurantId: string; phone: string }> {
  const { assertVendor } = await import("./vendor.server");
  const { getRestaurantPhoneState, requireMobilePhone } =
    await import("./phone-verification.server");
  const restaurantId = await assertVendor(context.supabase, context.userId, {
    allowUnverifiedPhone: true,
  });
  const phone = requireMobilePhone(rawPhone);
  const state = await getRestaurantPhoneState(restaurantId);
  if (state.normalized !== phone) {
    throw new Error("Önce işletme telefonunu bu numara olarak kaydedin.");
  }
  return { restaurantId, phone };
}

export const sendPhoneVerificationCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ phone: phoneSchema, purpose: purposeSchema }).parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
      // IP sınırı geniş: aynı operatör IP'sini paylaşan müşteriler birbirini
      // engellemesin; asıl sınırlar numara ve kullanıcı başına.
      await enforceSensitiveRateLimit("phone-code-send", 40, 60 * 60 * 1000);
      const { sendPhoneCode, requireMobilePhone } = await import("./phone-verification.server");
      const phone =
        data.purpose === "vendor"
          ? (await vendorRestaurantForPhone(context, data.phone)).phone
          : requireMobilePhone(data.phone);
      const result = await sendPhoneCode({ userId: context.userId, phone });
      return { ok: true as const, masked: maskPhoneForDisplay(phone), ...result };
    }),
  );

export const verifyPhoneVerificationCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({ phone: phoneSchema, code: z.string().trim().max(12), purpose: purposeSchema })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
      await enforceSensitiveRateLimit("phone-code-verify", 60, 15 * 60 * 1000);
      const { verifyPhoneCode, markRestaurantPhoneVerified } =
        await import("./phone-verification.server");
      const vendor =
        data.purpose === "vendor" ? await vendorRestaurantForPhone(context, data.phone) : null;
      const { phone } = await verifyPhoneCode({
        userId: context.userId,
        phone: data.phone,
        code: data.code,
      });
      if (vendor) await markRestaurantPhoneVerified(vendor.restaurantId, phone);
      return { ok: true as const };
    }),
  );

/** İşletme paneli kapısı: zorunluluk ve işletme telefonunun durumu. */
export const getVendorPhoneGate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { getRestaurantPhoneState } = await import("./phone-verification.server");
      const restaurantId = await assertVendor(context.supabase, context.userId, {
        allowUnverifiedPhone: true,
      });
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [state, restaurant] = await Promise.all([
        getRestaurantPhoneState(restaurantId),
        supabaseAdmin.from("restaurants").select("name").eq("id", restaurantId).maybeSingle(),
      ]);
      return {
        restaurantName: restaurant.data?.name ?? "",
        required: state.required,
        verified: state.verified,
        mobile: state.mobile,
        contactPhone: state.contactPhone ? formatPhoneDisplay(state.contactPhone) : null,
      };
    }),
  );

/**
 * Doğrulama ekranından işletme telefonunu değiştirir (sabit hat veya yanlış
 * numara kayıtlıysa). Yalnız cep numarası; başka işletmenin numarası olamaz.
 */
export const setVendorPhoneForVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ phone: phoneSchema }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { requireMobilePhone } = await import("./phone-verification.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId, {
        allowUnverifiedPhone: true,
      });
      const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
      await enforceSensitiveRateLimit("vendor-phone-change", 10, 60 * 60 * 1000);
      const phone = requireMobilePhone(data.phone);
      const display = formatPhoneDisplay(phone.replace(/^90/, "0"));
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { isPhoneTaken, DUPLICATE_BUSINESS_PHONE_ERROR } = await import("./business-phone");
      const [others, applications] = await Promise.all([
        supabaseAdmin.from("restaurants").select("contact_phone").neq("id", restaurantId),
        supabaseAdmin.from("business_applications").select("contact_phone").eq("status", "pending"),
      ]);
      const phones = [
        ...(others.data ?? []).map((row) => row.contact_phone),
        ...(applications.data ?? []).map((row) => row.contact_phone),
      ];
      if (isPhoneTaken(display, phones)) throw new Error(DUPLICATE_BUSINESS_PHONE_ERROR);
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.phone.change_for_verification",
          entity: "restaurants",
          entityId: restaurantId,
          detail: { phone: maskPhoneForDisplay(phone) },
        },
        async () => {
          const { error } = await supabaseAdmin
            .from("restaurants")
            .update({ contact_phone: display })
            .eq("id", restaurantId);
          if (error) throw new Error(error.message);
          return { ok: true as const, contactPhone: display };
        },
      );
    }),
  );

// ---------------------------------------------------------------- kurucu

/** Kurucu: zorunluluk anahtarı ve doğrulama şablonunun Meta onay durumu. */
export const getPhoneVerificationSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { clearPhoneVerificationRequiredCache, isPhoneVerificationRequired } =
        await import("./phone-verification.server");
      clearPhoneVerificationRequiredCache();
      const [required, templateEvents, manual, businesses] = await Promise.all([
        isPhoneVerificationRequired(),
        supabaseAdmin
          .from("audit_logs")
          .select("action, detail, created_at")
          .eq("action", "whatsapp.template_status")
          .contains("detail", { template: "telefon_dogrulama" })
          .order("created_at", { ascending: false })
          .limit(1),
        supabaseAdmin
          .from("verified_phones")
          .select("id, phone, created_at")
          .is("user_id", null)
          .order("created_at", { ascending: false })
          .limit(50),
        supabaseAdmin
          .from("restaurants")
          .select("id, contact_phone, phone_verified_number")
          .eq("is_active", true),
      ]);
      const latest = templateEvents.data?.[0]?.detail as { value?: string } | undefined;
      const { fetchAllTemplateStatuses } = await import("./whatsapp.server");
      const live = await fetchAllTemplateStatuses();
      // Meta listesi okunduysa ve şablon yoksa: henüz oluşturulmamış.
      const liveStatus = live ? (live.get("telefon_dogrulama")?.status ?? "NOT_FOUND") : null;
      const activeBusinesses = businesses.data ?? [];
      const verifiedBusinesses = activeBusinesses.filter(
        (row) =>
          row.phone_verified_number &&
          row.phone_verified_number === normalizePhone(row.contact_phone),
      ).length;
      return {
        required,
        templateStatus: liveStatus ?? latest?.value ?? null,
        manualPhones: (manual.data ?? []).map((row) => ({
          id: row.id,
          phone: formatPhoneDisplay(row.phone.replace(/^90/, "0")),
          createdAt: row.created_at,
        })),
        businesses: { total: activeBusinesses.length, verified: verifiedBusinesses },
      };
    }),
  );

export const setPhoneVerificationRequired = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ required: z.boolean() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      const { audited } = await import("./audit.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      if (data.required) {
        // Şablon onaylı değilken açılırsa kimse kod alamaz, sipariş veremez.
        // Meta'dan okunamazsa web kancasının bildirdiği son duruma bakılır.
        const { fetchTemplateStatus } = await import("./whatsapp.server");
        let status = await fetchTemplateStatus("telefon_dogrulama");
        if (status === null) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: events } = await supabaseAdmin
            .from("audit_logs")
            .select("detail")
            .eq("action", "whatsapp.template_status")
            .contains("detail", { template: "telefon_dogrulama" })
            .order("created_at", { ascending: false })
            .limit(1);
          status = (events?.[0]?.detail as { value?: string } | undefined)?.value ?? null;
        }
        if (status !== "APPROVED") {
          throw new Error(
            "Doğrulama şablonu (telefon_dogrulama) Meta'da onaylı görünmüyor; zorunluluk açılamadı.",
          );
        }
      }
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "phone_verification.required",
          entity: "site_settings",
          entityId: "global",
          detail: { required: data.required },
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin
            .from("site_settings")
            .update({ phone_verification_required: data.required })
            .eq("id", "global");
          if (error) throw new Error(error.message);
          const { clearPhoneVerificationRequiredCache } =
            await import("./phone-verification.server");
          clearPhoneVerificationRequiredCache();
          return { ok: true as const };
        },
      );
    }),
  );

/**
 * Kurucu: WhatsApp'ı olmayan ya da kod alamayan müşterinin numarasını elle
 * doğrulanmış sayar (müşteriyle telefonda konuşup teyit ettikten sonra).
 */
export const manuallyVerifyPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ phone: phoneSchema }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      const { audited } = await import("./audit.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const normalized = normalizePhone(data.phone);
      if (!normalized || !/^905\d{9}$/.test(normalized)) throw new Error(PHONE_NOT_MOBILE_MESSAGE);
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "phone_verification.manual",
          entity: "verified_phones",
          entityId: null,
          detail: { phone: maskPhoneForDisplay(normalized) },
        },
        async () => {
          const { rememberVerifiedPhone } = await import("./phone-verification.server");
          await rememberVerifiedPhone({
            phone: normalized,
            userId: null,
            method: "manual",
            verifiedBy: context.userId,
          });
          return { ok: true as const };
        },
      );
    }),
  );

export const removeManualVerifiedPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("verified_phones")
        .delete()
        .eq("id", data.id)
        .is("user_id", null);
      if (error) throw new Error(error.message);
      return { ok: true as const };
    }),
  );

/** Kurucu: işletmenin şu anki telefonunu elle doğrulanmış sayar. */
export const manuallyVerifyBusinessPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ restaurantId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      const { audited } = await import("./audit.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { getRestaurantPhoneState, markRestaurantPhoneVerified } =
        await import("./phone-verification.server");
      const state = await getRestaurantPhoneState(data.restaurantId);
      if (!state.normalized || !state.mobile) throw new Error(PHONE_NOT_MOBILE_MESSAGE);
      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "phone_verification.business_manual",
          entity: "restaurants",
          entityId: data.restaurantId,
          detail: { phone: maskPhoneForDisplay(state.normalized) },
        },
        async () => {
          await markRestaurantPhoneVerified(data.restaurantId, state.normalized!);
          return { ok: true as const };
        },
      );
    }),
  );
