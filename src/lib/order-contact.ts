import { formatPrice } from "./format";
import { formatPhoneDisplay, toTelHref } from "./phone";
import { toWhatsAppId } from "./whatsapp";

/**
 * Müşteri ile işletmenin doğrudan iletişimi.
 *
 * Platformun 0850 numarası yalnız otomatik bildirim hattıdır; sipariş
 * konuşması müşteri ile işletme arasında, kendi telefon ve WhatsApp
 * hesaplarından, aracısız yürür. Bu modül her iki tarafa verilecek
 * "Ara" ve "WhatsApp'tan yaz" bağlantılarını ve hazır mesajları üretir.
 */

/** Siparişin kısa kodu (konuşmada siparişi tanımak için): ilk 8 hane. */
export function orderCode(orderId: string): string {
  return orderId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** wa.me sohbet bağlantısı; numara WhatsApp'a uygun değilse (sabit hat) null. */
export function whatsappChatLink(phone: string | null | undefined, text?: string): string | null {
  const id = toWhatsAppId(phone);
  if (!id) return null;
  return text ? `https://wa.me/${id}?text=${encodeURIComponent(text)}` : `https://wa.me/${id}`;
}

export type ContactLinks = {
  phoneDisplay: string | null;
  telHref: string | null;
  whatsappHref: string | null;
};

export function contactLinks(phone: string | null | undefined, text?: string): ContactLinks {
  const raw = phone?.trim() || null;
  return {
    phoneDisplay: raw ? formatPhoneDisplay(raw) : null,
    telHref: toTelHref(raw),
    whatsappHref: whatsappChatLink(raw, text),
  };
}

/** Müşterinin işletmeye yazacağı hazır mesaj. */
export function customerToBusinessText(input: { businessName: string; orderId: string }): string {
  return `Merhaba ${input.businessName}, Silvan Cebimde üzerinden verdiğim ${orderCode(input.orderId)} kodlu sipariş hakkında yazıyorum.`;
}

/** İşletmenin müşteriye yazacağı hazır mesaj. */
export function businessToCustomerText(input: {
  businessName: string;
  recipientName: string | null;
  orderId: string;
}): string {
  const name = input.recipientName?.trim() ? ` ${input.recipientName.trim()}` : "";
  return `Merhaba${name}, ${input.businessName} olarak Silvan Cebimde üzerinden verdiğiniz ${orderCode(input.orderId)} kodlu sipariş hakkında yazıyoruz.`;
}

// ------------------------------------------------------------------
// WhatsApp doğrudan sipariş — bütün işletmeler (8 Aralık 2026, sahibin kararı)
//
// Platform numarası (0850) kullanılmaz: ödeme sayfasındaki düğme müşterinin
// kendi WhatsApp'ını işletmenin numarasına sipariş özetiyle açar, müşteri
// "Gönder"e basar; sipariş uygulamada oluşmaz. Durum mesajlarını işletme kendi
// WhatsApp'ından gönderir. Simpil Çiftliği'nde denendi, sonra herkese açıldı.
//
// İşletmenin WhatsApp kullanabilen bir cep telefonu yoksa (sabit hat) sipariş
// telefonla alınır: ödeme sayfası "İşletmeyi ara" ekranı gösterir, sunucu bu
// işletmelere uygulamada sipariş kabul etmez (0850 bildirim hattı kapalı,
// sipariş işletmeye ulaşmazdı). Kurucu kararı, 9 Aralık 2026.

export const PHONE_ORDER_ONLY_MESSAGE =
  "Bu işletme siparişleri telefonla alıyor. Lütfen işletmeyi arayın.";

/** İşletmeye WhatsApp'tan sipariş gönderilebilir mi (cep telefonu var mı)? */
export function canOrderViaWhatsApp(phone: string | null | undefined): boolean {
  return whatsappChatLink(phone) !== null;
}

/**
 * Deneme döneminde (Simpil Çiftliği) uygulamada oluşmuş siparişlerin sayfasında
 * "WhatsApp'tan tekrar gönder" kartı kalır. Diğer işletmelerin uygulamadaki
 * siparişleri normal sipariştir; kart gösterilmez.
 */
export const LEGACY_WHATSAPP_PILOT_IDS: ReadonlySet<string> = new Set([
  "557b3793-1b1c-4198-817a-a31f6db43eb4",
]);

export type OrderSummaryInput = {
  businessName: string;
  /** Uygulamada kayıtlı sipariş varsa kodu mesaja eklenir. */
  orderId?: string | null;
  items: ReadonlyArray<{ name: string; quantity: number; unitPrice?: number | null }>;
  /** Ürünlerin toplamı; verilmezse birim fiyatlardan hesaplanır. */
  subtotal?: number | null;
  deliveryFee?: number | null;
  total: number;
  deliveryType: string | null;
  recipientName: string | null;
  phone: string | null;
  street: string | null;
  district: string | null;
  city: string | null;
  directions?: string | null;
  note: string | null;
};

/**
 * Müşterinin işletmeye WhatsApp'tan gönderdiği sipariş: ürünler (adet,
 * birim fiyat, tutar), ara toplam, teslimat ücreti, toplam, ödeme,
 * teslimat/adres, not ve alıcı. İşletme siparişi bu mesajdan hazırlar.
 */
export function orderToBusinessMessage(input: OrderSummaryInput): string {
  const lines = [
    `Merhaba ${input.businessName}, Silvan Cebimde'den sipariş veriyorum.`,
    ...(input.orderId ? [`Sipariş kodu: ${orderCode(input.orderId)}`] : []),
    "",
    "Ürünler:",
    ...input.items.map((item) =>
      item.unitPrice != null
        ? `• ${item.quantity} × ${item.name} (${formatPrice(item.unitPrice)}) = ${formatPrice(item.unitPrice * item.quantity)}`
        : `• ${item.quantity} × ${item.name}`,
    ),
    "",
  ];
  const computed = input.items.every((item) => item.unitPrice != null)
    ? input.items.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0)
    : null;
  const subtotal = input.subtotal ?? computed;
  if (subtotal != null) lines.push(`Ara toplam: ${formatPrice(subtotal)}`);
  if (input.deliveryType !== "gel_al" && input.deliveryFee != null) {
    lines.push(
      `Teslimat ücreti: ${input.deliveryFee > 0 ? formatPrice(input.deliveryFee) : "Ücretsiz"}`,
    );
  }
  lines.push(`Toplam: ${formatPrice(input.total)}`, "Ödeme: Kapıda (nakit veya kart)", "");
  if (input.deliveryType === "gel_al") {
    lines.push("Teslimat: Gelip alacağım");
  } else {
    const address = [input.street, [input.district, input.city].filter(Boolean).join(" / ")]
      .filter((part) => part && part.trim())
      .join(", ");
    if (address) lines.push(`Adres: ${address}`);
    if (input.directions?.trim()) lines.push(`Adres tarifi: ${input.directions.trim()}`);
  }
  if (input.note?.trim()) lines.push(`Not: ${input.note.trim()}`);
  const who = [input.recipientName?.trim(), input.phone?.trim()].filter(Boolean).join(" · ");
  if (who) lines.push(`Alıcı: ${who}`);
  return lines.join("\n");
}

/** İşletmenin müşteriye kendi WhatsApp'ından göndereceği durum mesajları. */
export function customerStatusMessages(input: {
  businessName: string;
  recipientName: string | null;
  orderId: string;
  deliveryType: string | null;
}): Array<{ key: string; label: string; text: string }> {
  const hello = input.recipientName?.trim()
    ? `Merhaba ${input.recipientName.trim()}, `
    : "Merhaba, ";
  const code = orderCode(input.orderId);
  const sign = `\n– ${input.businessName}`;
  const pickup = input.deliveryType === "gel_al";
  return [
    {
      key: "preparing",
      label: "Hazırlanıyor",
      text: `${hello}${code} kodlu siparişinizi aldık, hazırlıyoruz.${sign}`,
    },
    pickup
      ? {
          key: "ready",
          label: "Hazır",
          text: `${hello}${code} kodlu siparişiniz hazır, gelip teslim alabilirsiniz.${sign}`,
        }
      : {
          key: "on_the_way",
          label: "Yola çıktı",
          text: `${hello}${code} kodlu siparişiniz yola çıktı, kısa süre içinde adresinizde olacak.${sign}`,
        },
    {
      key: "delivered",
      label: "Teslim edildi",
      text: `${hello}${code} kodlu siparişiniz teslim edildi. Bizi tercih ettiğiniz için teşekkür ederiz!${sign}`,
    },
  ];
}
