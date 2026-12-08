import { PRODUCTION_OAUTH_ORIGIN } from "@/lib/google-oauth";

export type ShareableBusiness = {
  name: string;
  slug: string;
  tagline?: string | null;
  category?: string | null;
  contact_phone?: string | null;
  cover_image_url?: string | null;
  logo_url?: string | null;
  updated_at?: string | null;
};

export type SharePayload = { title: string; text: string; url: string };

export type ShareTarget = "whatsapp" | "telegram" | "facebook" | "x" | "sms" | "email";

/** Paylaşılan bağlantı, hangi alan adından bakılırsa bakılsın üretim adresine gider. */
export function businessShareUrl(slug: string): string {
  return `${PRODUCTION_OAUTH_ORIGIN}/restoran/${encodeURIComponent(slug)}`;
}

/** İşletmenin son güncellenme zamanından kısa sürüm etiketi ("mx1i5kkk"). */
function shareVersion(updatedAt: string | null | undefined): string | null {
  const time = updatedAt ? Date.parse(updatedAt) : Number.NaN;
  return Number.isFinite(time) ? time.toString(36) : null;
}

/**
 * Paylaşılan (ve og:url'de bildirilen) bağlantı: işletme sayfası + sürüm.
 *
 * YAŞANDI: işletme adı düzeltildikten sonra yeniden paylaşımda WhatsApp eski
 * adı ve eski kartı göstermeye devam etti. WhatsApp önizlemeyi paylaşılan
 * adrese göre saklıyor ve aynı adresi yeniden okumuyor; sayfa ve kart doğru
 * olsa da önbellekteki eski önizleme geliyordu. İşletme güncellendikçe
 * (restaurants.updated_at) adres değiştiği için yeni paylaşım yeni önizleme
 * alır. Sayfa `v` parametresini yok sayar; canonical adres sürümsüz kalır.
 */
export function businessShareLink(
  business: Pick<ShareableBusiness, "slug" | "updated_at">,
): string {
  const base = businessShareUrl(business.slug);
  const version = shareVersion(business.updated_at);
  return version ? `${base}?v=${version}` : base;
}

export function businessSharePayload(business: ShareableBusiness): SharePayload {
  const url = businessShareLink(business);
  const tagline = business.tagline?.trim();
  const text = tagline ? `${business.name} — ${tagline}` : business.name;
  return { title: business.name, text, url };
}

/**
 * Bağlantı önizlemesinin (WhatsApp, Telegram, Facebook, X) açıklaması:
 * yalnızca adres değil, işletmenin menüsünden örnekler ve telefonu da görünür.
 */
export function businessShareDescription(
  business: Pick<ShareableBusiness, "name" | "tagline" | "category" | "contact_phone">,
  items: ReadonlyArray<{ name: string }> = [],
): string {
  const parts: string[] = [];
  const tagline = business.tagline?.trim();
  parts.push(tagline || business.category?.trim() || `${business.name} Uygulamam cebimde'de`);
  const menu = items
    .map((item) => item.name.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (menu.length > 0) {
    const more = items.length > menu.length ? ` ve ${items.length - menu.length} ürün daha` : "";
    parts.push(`Menü: ${menu.join(", ")}${more}`);
  }
  const phone = business.contact_phone?.trim();
  if (phone) parts.push(`Tel: ${phone}`);
  return parts.join(" · ").slice(0, 300);
}

/**
 * Önizleme görseli: kapak, yoksa logo, o da yoksa uygulama simgesi.
 *
 * Her zaman TAM adres döner. YAŞANDI: yüklenen görseller veritabanında
 * göreli yol olarak duruyor (/api/public/media/...); WhatsApp ve Facebook
 * og:image'da göreli adresi yok sayıyor, önizlemede fotoğraf çıkmıyordu.
 */
export function businessShareImage(
  business: Pick<ShareableBusiness, "cover_image_url" | "logo_url">,
): string {
  const raw = business.cover_image_url?.trim() || business.logo_url?.trim() || "/app-icon-512.png";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${PRODUCTION_OAUTH_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

/**
 * Paylaşım kartının dışarıdan indirebileceği ve yönlendirebileceği görsel
 * sunucuları. Kendi alan adımız dışında yalnız bilinen görsel depoları:
 * sunucunun rastgele adreslere istek atmasını (SSRF) ve kart adresinin
 * herhangi bir siteye yönlendirmesini önler.
 */
const SHARE_IMAGE_HOSTS = new Set([
  "uygulamamcebimde.online",
  "cdn.myikas.com",
  "images.unsplash.com",
]);

export function isAllowedShareImageUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return SHARE_IMAGE_HOSTS.has(host) || host.endsWith(".supabase.co");
}

/** Kart çizilemezse yönlendirilecek görsel: izinli değilse uygulama simgesi. */
export function safeShareFallbackImage(candidate: string | null | undefined): string {
  if (candidate && isAllowedShareImageUrl(candidate)) return candidate;
  return `${PRODUCTION_OAUTH_ORIGIN}/app-icon-512.png`;
}

/**
 * Bağlantı önizlemesinin görseli: işletme sayfasının görünümü (kapak, ad,
 * puan/saat, telefon, menüden ürünler) — 1080×1350 dikey JPEG, sunucuda
 * çiziliyor (src/routes/api/public/share-card.$slug.ts).
 *
 * `v` önbelleği kırar: işletme bilgisi ya da ürün sayısı değişince
 * platformlar yeni adresi yeni görsel olarak alır.
 */
export const SHARE_CARD_SIZE = { width: 1080, height: 1350 } as const;

export function businessShareCardUrl(
  business: Pick<ShareableBusiness, "slug"> & { updated_at?: string | null },
  itemCount = 0,
): string {
  const version = `${shareVersion(business.updated_at) ?? "0"}-${itemCount}`;
  return `${PRODUCTION_OAUTH_ORIGIN}/api/public/share-card/${encodeURIComponent(business.slug)}?v=${version}`;
}

/**
 * Uygulamanın kendisini paylaşma (üst menüdeki paylaş düğmesi). Bağlantı akıllı
 * indirme adresi: telefonda doğru mağazayı, bilgisayarda indirme sayfasını
 * açar (src/routes/uygulama.tsx). Önizleme görseli public/share altında.
 */
export const APP_SHARE_URL = `${PRODUCTION_OAUTH_ORIGIN}/uygulama`;
export const APP_SHARE_IMAGE = `${PRODUCTION_OAUTH_ORIGIN}/share/silvan-cebimde-sehriniz-cebinizde.jpg`;
export const APP_SHARE_DESCRIPTION =
  "Silvan'ın yerel işletmeleri tek uygulamada: menüler, sipariş ve iletişim. Google Play ve App Store'da.";

export function appSharePayload(): SharePayload {
  return {
    title: "Silvan Cebimde",
    text: "Silvan Cebimde — Silvan'ın yerel işletmeleri tek uygulamada",
    url: APP_SHARE_URL,
  };
}

export function shareTargetUrl(target: ShareTarget, payload: SharePayload): string {
  const enc = encodeURIComponent;
  const full = `${payload.text}\n${payload.url}`;
  switch (target) {
    case "whatsapp":
      return `https://wa.me/?text=${enc(full)}`;
    case "telegram":
      return `https://t.me/share/url?url=${enc(payload.url)}&text=${enc(payload.text)}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${enc(payload.url)}`;
    case "x":
      return `https://x.com/intent/post?text=${enc(payload.text)}&url=${enc(payload.url)}`;
    case "sms":
      return `sms:?&body=${enc(full)}`;
    case "email":
      return `mailto:?subject=${enc(payload.title)}&body=${enc(full)}`;
  }
}

/** "/restoran/<slug>" ise işletmenin slug'ı, değilse null. */
export function businessSlugFromPath(pathname: string): string | null {
  const match = /^\/restoran\/([^/?#]+)\/?$/.exec(pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
