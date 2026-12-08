import { getRequest } from "@tanstack/react-start/server";
import { formatPrice } from "@/lib/format";

/**
 * Yeni siparişte işletmeye bildirim. Tek kanal WhatsApp: işletme "WhatsApp'tan
 * sipariş bildirimi"ni açtıysa iletişim numarasına onaylı şablon gider.
 * Telefon bildirimi (push), e-posta ve uygulama içi bildirim kaldırıldı
 * (7 Aralık 2026, kurucu kararı). Hata siparişi geri almaz.
 */
export async function notifyVendorOfNewOrder(orderId: string): Promise<void> {
  try {
    await notifyVendorOfNewOrderUnsafe(orderId);
  } catch (error) {
    console.error("[order-vendor-alert] bildirim tamamlanamadı", {
      orderId,
      code: error && typeof error === "object" && "code" in error ? error.code : undefined,
    });
  }
}

/** DB kaydı bittikten sonra çağrılır; bildirim hatası her zaman ok:true döner. */
export async function finishPlacedOrder(
  placed: { id: string; total: number },
  notify: (orderId: string) => Promise<void> = notifyVendorOfNewOrder,
): Promise<{ ok: true; id: string; total: number }> {
  try {
    continueAfterResponse(
      notify(placed.id).catch((error) => {
        console.error("[order-vendor-alert] bildirim başlatılamadı", {
          orderId: placed.id,
          code: error && typeof error === "object" && "code" in error ? error.code : undefined,
        });
      }),
    );
  } catch {
    console.error("[order-vendor-alert] bildirim başlatılamadı", { orderId: placed.id });
  }
  return { ok: true as const, id: placed.id, total: placed.total };
}

type WaitUntilRequest = Request & {
  waitUntil?: (p: Promise<unknown>) => void;
  runtime?: { cloudflare?: { context?: { waitUntil?: (p: Promise<unknown>) => void } } };
};

/** Nitro Cloudflare `request.waitUntil` (ExecutionContext); yoksa izlenen promise event loop'ta sürer. */
function continueAfterResponse(task: Promise<unknown>): void {
  try {
    const request = getRequest() as WaitUntilRequest;
    if (typeof request.waitUntil === "function") {
      request.waitUntil(task);
      return;
    }
    const cfWaitUntil = request.runtime?.cloudflare?.context?.waitUntil;
    if (typeof cfWaitUntil === "function") {
      cfWaitUntil.call(request.runtime?.cloudflare?.context, task);
    }
  } catch {
    // Request ALS yok (unit test / Node): .catch ile izlenen promise event loop'ta sürer.
  }
}

async function notifyVendorOfNewOrderUnsafe(orderId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select("id, restaurant_id, recipient_name, total, order_items(name, quantity)")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) return;

  const { data: restaurant, error: restaurantError } = await supabaseAdmin
    .from("restaurants")
    .select("id, contact_phone, delivery_type, whatsapp_order_alerts")
    .eq("id", order.restaurant_id)
    .maybeSingle();
  if (restaurantError) throw restaurantError;
  if (!restaurant || !restaurant.whatsapp_order_alerts) return;
  // WhatsApp doğrudan sipariş pilotu: sipariş işletmeye müşterinin kendi
  // WhatsApp'ından gider, platform numarası kullanılmaz.
  const { isWhatsAppDirect } = await import("./order-contact");
  if (isWhatsAppDirect(restaurant.id)) return;

  const { WHATSAPP_TEMPLATES, deliveryLabel, orderItemsSummary, templateParam, toWhatsAppId } =
    await import("./whatsapp");
  const to = toWhatsAppId(restaurant.contact_phone);
  if (!to) return;

  const { sendOrderTemplate } = await import("./whatsapp.server");
  await sendOrderTemplate({
    orderId: order.id,
    restaurantId: restaurant.id,
    to,
    template: WHATSAPP_TEMPLATES.vendorNewOrder,
    params: [
      templateParam(order.recipient_name, 60),
      templateParam(
        orderItemsSummary(
          (order.order_items ?? []).map((line) => ({
            name: line.name,
            quantity: Number(line.quantity),
          })),
        ),
      ),
      templateParam(formatPrice(Number(order.total)), 40),
      templateParam(deliveryLabel(restaurant.delivery_type), 60),
    ],
  });
}
