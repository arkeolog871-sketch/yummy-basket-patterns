import { openTelHref } from "./ios";
import { isAndroidWebView } from "./maps";
import { isAndroidNativeShell, isIosNativeShell } from "./native-shell";

/**
 * "Ara" ve "WhatsApp'tan yaz" bağlantılarını açar. Android ve iPhone
 * uygulamasında tel: ve wa.me bağlantıları WebView içinde açılmaz; yerel
 * kabuğun dış uygulama yönlendirmesi kullanılır. Tarayıcıda yeni sekme.
 */
export function openTelLink(event: { preventDefault: () => void }, href: string) {
  event.preventDefault();
  openTelHref(href);
}

const WHATSAPP_CHAT_HREF = /^https:\/\/wa\.me\/\d{8,15}(\?text=[^#\s]*)?$/;

export function isWhatsAppChatHref(href: string): boolean {
  return WHATSAPP_CHAT_HREF.test(href);
}

/**
 * wa.me bağlantısını WhatsApp'ta açar. Tıklamanın içinde (bekleme olmadan)
 * çağrılmalı; yoksa tarayıcı yeni sekmeyi engelleyebilir.
 *
 * - Android uygulaması: sayfa içi gezinme WebViewClient'a düşer, o da wa.me'yi
 *   WhatsApp'a verir; WebView bulunduğu sayfada kalır. (Yerel harita köprüsü
 *   wa.me'yi sessizce yok saydığı için kullanılmaz.)
 * - iPhone uygulaması: window.open bağlantıyı sistemde açar.
 * - Tarayıcı: yeni sekme; engellenirse aynı sekme.
 */
export function openWhatsAppHref(href: string): boolean {
  if (typeof window === "undefined" || !isWhatsAppChatHref(href)) return false;
  if (isAndroidNativeShell() || isAndroidWebView()) {
    window.location.href = href;
    return true;
  }
  if (isIosNativeShell()) {
    window.open(href, "_blank");
    return true;
  }
  const opened = window.open(href, "_blank");
  if (opened) {
    try {
      opened.opener = null;
    } catch {
      /* başka köken */
    }
    return true;
  }
  window.location.assign(href);
  return true;
}

export function openWhatsAppLink(event: { preventDefault: () => void }, href: string) {
  event.preventDefault();
  if (!openWhatsAppHref(href)) window.open(href, "_blank", "noopener,noreferrer");
}
