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
// WhatsApp doğrudan sipariş (pilot)
//
// Platform numarası (0850) kullanılmaz: sipariş verilince müşterinin kendi
// WhatsApp'ı işletmenin numarasına sipariş özetiyle açılır, müşteri
// "Gönder"e basar; durum mesajlarını işletme kendi WhatsApp'ından gönderir.
// Pilot listesindeki işletmelere 0850'den hiçbir bildirim gitmez.

/** Pilot işletmeler (restaurants.id). İlk deneme: Simpil Çiftliği. */
export const WHATSAPP_DIRECT_PILOT_IDS: ReadonlySet<string> = new Set([
  "557b3793-1b1c-4198-817a-a31f6db43eb4",
]);

export function isWhatsAppDirect(restaurantId: string | null | undefined): boolean {
  return Boolean(restaurantId && WHATSAPP_DIRECT_PILOT_IDS.has(restaurantId));
}

export type OrderSummaryInput = {
  businessName: string;
  orderId: string;
  items: ReadonlyArray<{ name: string; quantity: number }>;
  total: number;
  deliveryType: string | null;
  recipientName: string | null;
  phone: string | null;
  street: string | null;
  district: string | null;
  city: string | null;
  note: string | null;
};

/** Müşterinin işletmeye WhatsApp'tan göndereceği sipariş özeti. */
export function orderToBusinessMessage(input: OrderSummaryInput): string {
  const lines = [
    `Merhaba ${input.businessName}, Silvan Cebimde'den sipariş verdim.`,
    `Sipariş kodu: ${orderCode(input.orderId)}`,
    "",
    ...input.items.map((item) => `${item.quantity} × ${item.name}`),
    "",
    `Tutar: ${formatPrice(input.total)} (kapıda ödeme)`,
  ];
  if (input.deliveryType === "gel_al") {
    lines.push("Teslimat: Gelip alacağım");
  } else {
    const address = [input.street, [input.district, input.city].filter(Boolean).join(" / ")]
      .filter((part) => part && part.trim())
      .join(", ");
    if (address) lines.push(`Adres: ${address}`);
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
