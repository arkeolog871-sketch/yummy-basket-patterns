import { ORDER_STATUS_LABELS } from "@/lib/format";

type OrderForCustomerAlert = {
  id: string;
  user_id: string | null;
  restaurants?: { name: string } | null;
};

/**
 * Sipariş durumu değiştiğinde müşteriye push bildirimi gönderir. Sekme/uygulama
 * kapalıyken de ulaşması için — durum güncelleme akışını asla bozmaz, hata
 * yutulur.
 */
export async function notifyCustomerOfOrderStatus(
  order: OrderForCustomerAlert,
  status: string,
): Promise<void> {
  await notifyCustomerOnWhatsApp(order.id, status);
  if (!order.user_id) return;
  try {
    const label = ORDER_STATUS_LABELS[status] ?? status;
    const restaurantName = order.restaurants?.name ?? "Siparişiniz";
    const title = "Sipariş durumu güncellendi";
    const body = `${restaurantName} — ${label}`;
    const url = `/siparis/${order.id}`;

    const { insertNotifications } = await import("./notifications.server");
    await insertNotifications([
      {
        user_id: order.user_id,
        title,
        body,
        url,
        source_type: "order_status" as const,
        source_id: order.id,
      },
    ]);

    const { sendPushToUserIds } = await import("./push.server");
    // Siparişinin durumu değişti: müşterinin beklediği bilgi bu.
    await sendPushToUserIds([order.user_id], { title, body, url, urgent: true });
  } catch (error) {
    console.error("[order-customer-alert] push bildirimi başarısız", {
      orderId: order.id,
      code: error && typeof error === "object" && "code" in error ? error.code : undefined,
    });
  }
}

/**
 * Müşteri ödeme sayfasında "durumu WhatsApp'tan bildir" kutusunu
 * işaretlediyse onaylı şablon gider (hazırlanıyor, yolda / hazır, iptal).
 * Aynı sipariş için aynı şablon bir kez gider. Hata yutulur.
 */
async function notifyCustomerOnWhatsApp(orderId: string, status: string): Promise<void> {
  try {
    const { customerTemplateForStatus, templateParam, toWhatsAppId, WHATSAPP_TEMPLATES } =
      await import("./whatsapp");
    const { whatsappConfigured } = await import("./whatsapp.server");
    if (!whatsappConfigured()) return;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "id, phone, total, recipient_name, restaurant_id, whatsapp_updates, restaurants(name, address, district, city, delivery_type)",
      )
      .eq("id", orderId)
      .maybeSingle();
    if (error || !order || !order.whatsapp_updates) return;

    const restaurant = order.restaurants as {
      name: string;
      address: string | null;
      district: string | null;
      city: string | null;
      delivery_type: string | null;
    } | null;
    const template = customerTemplateForStatus(status, restaurant?.delivery_type);
    const to = toWhatsAppId(order.phone);
    if (!template || !to) return;

    const name = templateParam(restaurant?.name ?? "İşletme", 80);
    const { formatPrice } = await import("@/lib/format");
    const total = templateParam(formatPrice(Number(order.total)), 40);
    const address = templateParam(
      [restaurant?.address, restaurant?.district, restaurant?.city]
        .map((part) => (part ?? "").trim())
        .filter(Boolean)
        .join(", "),
      160,
    );
    const params =
      template === WHATSAPP_TEMPLATES.customerConfirmed ||
      template === WHATSAPP_TEMPLATES.customerCancelled
        ? [name, total]
        : template === WHATSAPP_TEMPLATES.customerReadyPickup
          ? [name, address]
          : [name];

    const { sendOrderTemplate } = await import("./whatsapp.server");
    await sendOrderTemplate({
      orderId: order.id,
      restaurantId: order.restaurant_id,
      to,
      template,
      params,
      urlButtonParam: order.id,
      contactName: order.recipient_name,
    });
  } catch (error) {
    console.error("[order-customer-alert] WhatsApp bildirimi başarısız", {
      orderId,
      code: error && typeof error === "object" && "code" in error ? error.code : undefined,
    });
  }
}
