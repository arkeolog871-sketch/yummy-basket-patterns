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

/** Bildirim hattına yazan müşteriye: siparişinin işletmesine yönlendirme. */
export function customerAutoReply(input: {
  businessName: string;
  businessPhone: string | null;
  orderId: string;
}): string {
  const links = contactLinks(
    input.businessPhone,
    customerToBusinessText({ businessName: input.businessName, orderId: input.orderId }),
  );
  const lines = [
    "Merhaba, bu numara Silvan Cebimde'nin otomatik bildirim hattıdır; buraya yazılan mesajlar işletmeye iletilmez.",
    "",
    `Siparişinizle ilgili ${input.businessName} ile doğrudan iletişime geçebilirsiniz:`,
  ];
  if (links.phoneDisplay) lines.push(`Telefon: ${links.phoneDisplay}`);
  if (links.whatsappHref) lines.push(`WhatsApp: ${whatsappChatLink(input.businessPhone)}`);
  lines.push("", "İşletmenin iletişim bilgileri uygulamada sipariş ayrıntısında da yer alır.");
  return lines.join("\n");
}

/** Siparişi bulunamayan kişiye genel yönlendirme. */
export const UNKNOWN_SENDER_AUTO_REPLY = [
  "Merhaba, bu numara Silvan Cebimde'nin otomatik bildirim hattıdır; buraya yazılan mesajlar işletmelere iletilmez.",
  "",
  "Bir siparişinizle ilgiliyse işletmenin telefonu ve WhatsApp bağlantısı uygulamada Siparişlerim > sipariş ayrıntısında yer alır.",
  "",
  "Platformla ilgili bir konuysa mesajınız ekibimize ulaştı, en kısa sürede dönüş yapacağız.",
].join("\n");

/** Bildirim hattına yazan işletmeye: müşteriye panelden ulaşma bilgisi. */
export const BUSINESS_AUTO_REPLY = [
  "Merhaba, bu numaraya yazdığınız mesajlar müşteriye değil Silvan Cebimde ekibine ulaşır.",
  "",
  "Müşteriye ulaşmak için işletme panelinde siparişin üzerindeki Ara veya WhatsApp'tan yaz düğmelerini kullanın.",
  "",
  "Platformla ilgili sorunuz için mesajınızı aldık, en kısa sürede dönüş yapacağız.",
].join("\n");

/** Aynı kişiye otomatik cevap en fazla bu aralıkta bir kez gider. */
export const AUTO_REPLY_INTERVAL_MS = 6 * 60 * 60 * 1000;

export const AUTO_REPLY_MARK = "otomatik_yonlendirme";
