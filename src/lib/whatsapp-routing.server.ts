import { normalizePhone } from "./phone";
import {
  AUTO_REPLY_INTERVAL_MS,
  AUTO_REPLY_MARK,
  BUSINESS_AUTO_REPLY,
  UNKNOWN_SENDER_AUTO_REPLY,
  customerAutoReply,
} from "./order-contact";

/**
 * 0850 bildirim hattına gelen mesajı yönlendirir. Platform müşteri ile
 * işletme arasında aracı olmaz:
 * - Müşteri yazdıysa (numarası son 90 günde bir siparişte geçiyorsa) o
 *   siparişin işletmesinin telefonu ve WhatsApp bağlantısıyla otomatik
 *   cevap gider; mesaj kurucunun gelen kutusunda okunmuş sayılır.
 * - İşletme yazdıysa müşteriye panelden ulaşması söylenir; mesaj kurucuya
 *   ulaşır (platform desteği).
 * - Tanınmayan numaraya genel yönlendirme; mesaj kurucuya ulaşır.
 * Aynı kişiye en fazla 6 saatte bir otomatik cevap gider.
 */
export type InboundRoute =
  | { kind: "business"; restaurantId: string }
  | { kind: "customer"; restaurantId: string; orderId: string }
  | { kind: "unknown" };

export function pickInboundRoute(
  waId: string,
  businesses: ReadonlyArray<{ id: string; contact_phone: string | null }>,
  orders: ReadonlyArray<{ id: string; phone: string | null; restaurant_id: string }>,
): InboundRoute {
  const business = businesses.find((row) => normalizePhone(row.contact_phone) === waId);
  if (business) return { kind: "business", restaurantId: business.id };
  // Siparişler en yeniden eskiye sıralı gelir: en son sipariş esas alınır.
  const order = orders.find((row) => normalizePhone(row.phone) === waId);
  if (order) return { kind: "customer", restaurantId: order.restaurant_id, orderId: order.id };
  return { kind: "unknown" };
}

export async function routeInboundMessage(waId: string): Promise<InboundRoute | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - AUTO_REPLY_INTERVAL_MS).toISOString();
    const { data: recent } = await supabaseAdmin
      .from("whatsapp_messages")
      .select("id")
      .eq("wa_id", waId)
      .eq("direction", "out")
      .eq("template_name", AUTO_REPLY_MARK)
      .gte("created_at", since)
      .limit(1);
    const throttled = (recent ?? []).length > 0;

    const ordersSince = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const [businesses, orders] = await Promise.all([
      supabaseAdmin.from("restaurants").select("id, name, contact_phone").limit(2000),
      supabaseAdmin
        .from("orders")
        .select("id, phone, restaurant_id, created_at")
        .gte("created_at", ordersSince)
        .order("created_at", { ascending: false })
        .limit(2000),
    ]);
    const route = pickInboundRoute(waId, businesses.data ?? [], orders.data ?? []);

    if (route.kind === "customer") {
      // Müşteri mesajı kurucunun işi değil: gelen kutusunda okunmuş sayılır.
      await supabaseAdmin
        .from("whatsapp_messages")
        .update({ read_at: new Date().toISOString() })
        .eq("wa_id", waId)
        .eq("direction", "in")
        .is("read_at", null);
    }
    if (throttled) return route;

    const { sendAutoReplyText } = await import("./whatsapp.server");
    if (route.kind === "customer") {
      const business = (businesses.data ?? []).find((row) => row.id === route.restaurantId);
      await sendAutoReplyText({
        to: waId,
        body: customerAutoReply({
          businessName: business?.name ?? "işletme",
          businessPhone: business?.contact_phone ?? null,
          orderId: route.orderId,
        }),
        restaurantId: route.restaurantId,
        orderId: route.orderId,
      });
    } else if (route.kind === "business") {
      await sendAutoReplyText({
        to: waId,
        body: BUSINESS_AUTO_REPLY,
        restaurantId: route.restaurantId,
      });
    } else {
      await sendAutoReplyText({ to: waId, body: UNKNOWN_SENDER_AUTO_REPLY });
    }
    return route;
  } catch {
    console.error("[whatsapp-routing] gelen mesaj yönlendirilemedi");
    return null;
  }
}
