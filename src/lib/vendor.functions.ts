import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";

const vendorStatusSchema = z.enum([
  "confirmed",
  "preparing",
  "on_the_way",
  "delivered",
  "cancelled",
]);

const deliveryTypeSchema = z.enum(["kurye", "kargo", "gel_al"]);

/** Oturumun rolünü ve (varsa) atandığı işletmeyi döner; yönlendirme kararları buna dayanır. */
export const getMyAccessContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { isFounderUser, listPageManagerRegions } = await import("./founder.server");
      const { getVendorRestaurantId } = await import("./vendor.server");
      const { isEmailVerified } = await import("./otp.server");
      const [isFounder, restaurantId, emailVerified, regions] = await Promise.all([
        isFounderUser(context.supabase, context.userId),
        getVendorRestaurantId(context.supabase, context.userId),
        isEmailVerified(context.userId),
        listPageManagerRegions(context.userId),
      ]);
      const isPageManager = !isFounder && regions.length > 0;
      return {
        isFounder,
        /** Sahibin bölgesel olarak yetkilendirdiği sayfa yöneticisi. */
        isPageManager,
        /** Bölge yöneticisinin yetkili olduğu şehir/ilçe listesi. */
        regions,
        isVendor: Boolean(restaurantId),
        restaurantId,
        emailVerified,
        role: isFounder
          ? "founder"
          : isPageManager
            ? "page_manager"
            : restaurantId
              ? "vendor"
              : "customer",
      } as const;
    }),
  );

/** İşletme paneli verisi: yalnızca atanan işletmenin kendi kaydı, ürünleri ve siparişleri. */
export const getVendorDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      const { supabase } = context;
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const [restaurant, items, orders, categories, media, alerts, adminMessages] =
        await Promise.all([
          supabase
            .from("restaurants")
            .select(
              "id, name, slug, sector, category, delivery_fee, delivery_type, min_order, delivery_minutes, opens_at, closes_at, is_open_manual, is_active, city, district, logo_url, cover_image_url, updated_at",
            )
            .eq("id", restaurantId)
            .maybeSingle(),
          supabaseAdmin
            .from("menu_items")
            .select(
              "id, name, description, price, is_available, is_popular, category_id, image_url, stock_quantity",
            )
            .eq("restaurant_id", restaurantId)
            .order("name"),
          supabase
            .from("orders")
            .select(
              "id, created_at, status, payment_status, total, subtotal, delivery_fee, recipient_name, phone, street, district, city, note, order_items(id, name, quantity, unit_price)",
            )
            .eq("restaurant_id", restaurantId)
            .order("created_at", { ascending: false })
            .limit(60),
          supabase
            .from("menu_categories")
            .select("id, name, position")
            .eq("restaurant_id", restaurantId)
            .order("position"),
          supabase
            .from("business_media")
            .select("id, url, kind, position, created_at")
            .eq("restaurant_id", restaurantId)
            .order("created_at", { ascending: false }),
          supabaseAdmin
            .from("order_vendor_alerts")
            .select("id, order_id, title, body, created_at, read_at")
            .eq("restaurant_id", restaurantId)
            .eq("channel", "in_app")
            .order("created_at", { ascending: false })
            .limit(40),
          supabase
            .from("admin_messages")
            .select("id, target_type, title, body, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
        ]);

      const firstError =
        restaurant.error ?? items.error ?? orders.error ?? categories.error ?? media.error ?? null;
      if (firstError) throw new Error(firstError.message);
      if (!restaurant.data) throw new Error("Atanan işletme bulunamadı");

      return {
        restaurant: restaurant.data,
        items: items.data ?? [],
        orders: orders.data ?? [],
        categories: categories.data ?? [],
        media: media.data ?? [],
        alerts: alerts.error ? [] : (alerts.data ?? []),
        adminMessages: adminMessages.error ? [] : (adminMessages.data ?? []),
      };
    }),
  );

/** Sipariş durumunu yalnızca siparişin sahibi işletme değiştirebilir. */
export const setVendorOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ id: z.string().uuid(), status: vendorStatusSchema }).parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.order.status",
          entity: "orders",
          entityId: data.id,
          detail: { status: data.status, restaurant_id: restaurantId },
        },
        async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: existing, error: existingError } = await supabaseAdmin
            .from("orders")
            .select("id, status")
            .eq("id", data.id)
            .eq("restaurant_id", restaurantId)
            .maybeSingle();
          if (existingError) throw new Error(existingError.message);
          if (!existing) throw new Error("Bu sipariş işletmenize ait değil");
          const wasAlreadyCancelled = existing.status === "cancelled";

          const { data: updated, error } = await supabaseAdmin
            .from("orders")
            .update({ status: data.status })
            .eq("id", data.id)
            .eq("restaurant_id", restaurantId)
            .select("id, user_id, restaurants(name)")
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (!updated) throw new Error("Bu sipariş işletmenize ait değil");

          // Sipariş iptal ediliyorsa (yalnızca daha önce iptal edilmemişse), stoğu
          // sınırlı ürünlerde geri ekle — müşteri iptalinde olduğu gibi.
          if (data.status === "cancelled" && !wasAlreadyCancelled) {
            const { data: items } = await supabaseAdmin
              .from("order_items")
              .select("menu_item_id, quantity")
              .eq("order_id", data.id);
            for (const item of items ?? []) {
              if (!item.menu_item_id) continue;
              await supabaseAdmin.rpc("increment_menu_item_stock", {
                p_id: item.menu_item_id,
                p_delta: item.quantity,
              });
            }
          }

          const { notifyCustomerOfOrderStatus } = await import("./order-customer-alert.server");
          await notifyCustomerOfOrderStatus(updated, data.status);
          return { ok: true };
        },
      );
    }),
  );

/** Mağazayı anlık açık/kapalı yapar. */
export const setVendorStoreOpen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ isOpen: z.boolean() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.store.open",
          entity: "restaurants",
          entityId: restaurantId,
          detail: { is_open_manual: data.isOpen },
        },
        async () => {
          const { error } = await context.supabase
            .from("restaurants")
            .update({ is_open_manual: data.isOpen })
            .eq("id", restaurantId);
          if (error) throw new Error(error.message);
          return { ok: true };
        },
      );
    }),
  );

/** İşletme kendi minimum sipariş tutarını belirler. */
export const setVendorMinOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ minOrder: z.number().min(0).max(100000) }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.min_order",
          entity: "restaurants",
          entityId: restaurantId,
          detail: { min_order: data.minOrder },
        },
        async () => {
          const { error } = await context.supabase
            .from("restaurants")
            .update({ min_order: data.minOrder })
            .eq("id", restaurantId);
          if (error) throw new Error(error.message);
          return { ok: true };
        },
      );
    }),
  );

/**
 * İşletme kendi teslimat şeklini (kendi kuryesi / kargo / yalnızca gel-al) ve
 * varsa ücretini belirler. "gel_al" seçildiğinde adrese teslimat yapılmadığı
 * için ücret her zaman sıfırlanır.
 */
export const setVendorDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({ deliveryType: deliveryTypeSchema, deliveryFee: z.number().min(0).max(10000) })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      const deliveryFee = data.deliveryType === "gel_al" ? 0 : data.deliveryFee;

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.delivery",
          entity: "restaurants",
          entityId: restaurantId,
          detail: { delivery_type: data.deliveryType, delivery_fee: deliveryFee },
        },
        async () => {
          const { error } = await context.supabase
            .from("restaurants")
            .update({ delivery_type: data.deliveryType, delivery_fee: deliveryFee })
            .eq("id", restaurantId);
          if (error) throw new Error(error.message);
          return { ok: true };
        },
      );
    }),
  );

/** Ürünün stok durumunu (Stokta var / yok) değiştirir. */
export const setVendorItemAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ id: z.string().uuid(), isAvailable: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.item.availability",
          entity: "menu_items",
          entityId: data.id,
          detail: { is_available: data.isAvailable },
        },
        async () => {
          const { data: updated, error } = await context.supabase
            .from("menu_items")
            .update({ is_available: data.isAvailable })
            .eq("id", data.id)
            .eq("restaurant_id", restaurantId)
            .select("id")
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (!updated) throw new Error("Bu ürün işletmenize ait değil");
          return { ok: true };
        },
      );
    }),
  );

/** Uygulama içi Yeni Sipariş bildirimini okundu işaretler. */
export const markVendorOrderAlertRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("order_vendor_alerts")
        .update({ read_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("restaurant_id", restaurantId)
        .eq("channel", "in_app");
      if (error) {
        if (/does not exist|schema cache|42P01|PGRST205/i.test(error.message)) return { ok: true };
        throw new Error(error.message);
      }
      return { ok: true };
    }),
  );

/** İşletmenin WhatsApp sipariş bildirimi ayarı ve mesajın gideceği numara. */
export const getVendorWhatsAppSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("restaurants")
        .select("whatsapp_order_alerts, contact_phone")
        .eq("id", restaurantId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const { toWhatsAppId, formatWhatsAppId } = await import("./whatsapp");
      const waId = toWhatsAppId(data?.contact_phone);
      return {
        enabled: Boolean(data?.whatsapp_order_alerts),
        phoneLabel: waId ? formatWhatsAppId(waId) : null,
      };
    }),
  );

/**
 * İşletme yeni siparişte WhatsApp mesajı almayı kendisi açar/kapatır
 * (Meta, mesaj atılan kişinin iznini şart koşuyor). Numara yoksa açılamaz.
 */
export const setVendorWhatsAppAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const { audited } = await import("./audit.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      if (data.enabled) {
        const { data: row } = await supabaseAdmin
          .from("restaurants")
          .select("contact_phone")
          .eq("id", restaurantId)
          .maybeSingle();
        const { toWhatsAppId } = await import("./whatsapp");
        if (!toWhatsAppId(row?.contact_phone)) {
          throw new Error(
            "İşletmenin kayıtlı telefon numarası yok. Numara eklenmesi için bizimle iletişime geçin.",
          );
        }
      }

      return audited(
        {
          actorId: context.userId,
          actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
          action: "vendor.whatsapp_alerts",
          entity: "restaurants",
          entityId: restaurantId,
          detail: { whatsapp_order_alerts: data.enabled },
        },
        async () => {
          const { error } = await supabaseAdmin
            .from("restaurants")
            .update({ whatsapp_order_alerts: data.enabled })
            .eq("id", restaurantId);
          if (error) throw new Error(error.message);
          return { ok: true };
        },
      );
    }),
  );
