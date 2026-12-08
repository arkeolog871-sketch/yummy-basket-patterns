type OrderForCustomerAlert = {
  id: string;
  user_id: string | null;
  restaurants?: { name: string } | null;
};

/**
 * Sipariş durumu değiştiğinde müşteriye bildirim. Tek kanal WhatsApp: müşteri
 * ödeme sayfasında izin verdiyse onaylı şablon gider. Telefon bildirimi ve
 * uygulama içi bildirim kaldırıldı (7 Aralık 2026). Durum güncelleme akışını
 * asla bozmaz, hata yutulur.
 */
export async function notifyCustomerOfOrderStatus(
  order: OrderForCustomerAlert,
  status: string,
): Promise<void> {
  await notifyCustomerOnWhatsApp(order.id, status);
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
    // Pilot işletmede durum mesajını işletme kendi WhatsApp'ından gönderir.
    const { isWhatsAppDirect } = await import("./order-contact");
    if (isWhatsAppDirect(order.restaurant_id)) return;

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
