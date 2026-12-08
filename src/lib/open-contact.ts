import { openTelHref } from "./ios";
import { openExternalUrl } from "./maps";

/**
 * "Ara" ve "WhatsApp'tan yaz" bağlantılarını açar. Android ve iPhone
 * uygulamasında tel: ve wa.me bağlantıları WebView içinde açılmaz; reklam
 * sayfasındaki gibi yerel köprü kullanılır. Tarayıcıda normal bağlantı.
 */
export function openTelLink(event: { preventDefault: () => void }, href: string) {
  event.preventDefault();
  openTelHref(href);
}

export function openWhatsAppLink(event: { preventDefault: () => void }, href: string) {
  event.preventDefault();
  if (!openExternalUrl(href)) window.open(href, "_blank", "noopener,noreferrer");
}
