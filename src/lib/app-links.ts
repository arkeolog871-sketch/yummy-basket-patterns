import { PRODUCTION_OAUTH_ORIGIN } from "@/lib/google-oauth";

/**
 * Paylaşılan işletme bağlantısını telefonda açan kişiyi uygulamaya taşır:
 * uygulama yüklüyse doğrudan o işletmenin sayfasına, değilse cihazına göre
 * Google Play'e ya da App Store'a.
 */

export const ANDROID_PACKAGE = "online.uygulamamcebimde.app";
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
/** App Store kaydı: "Silvan Cebimde", id6809810925 (iTunes lookup, Kasım 2026). */
export const APP_STORE_URL = "https://apps.apple.com/tr/app/silvan-cebimde/id6809810925";

export type MobilePlatform = "android" | "ios";

const BUSINESS_PATH = /^\/restoran\/[a-zA-Z0-9-]{1,80}$/;

/**
 * İşletme sayfasına dışarıdan (paylaşılan bağlantıyla) mı gelindi?
 *
 * - `?v=` taşıyan paylaşım bağlantısı (businessShareLink) her zaman sayılır.
 * - Etiketsiz bağlantı da sayılır, sayfaya sitenin dışından gelindiyse
 *   (WhatsApp, Instagram, SMS: referrer boş ya da başka alan adı).
 *   YAŞANDI: özellikten önce paylaşılan WhatsApp durumundaki bağlantıda
 *   `?v=` yoktu; kişi uygulamaya değil tarayıcıya düştü.
 * Siteyi kendi içinde gezen kişi (aynı alan adından gelen) mağazaya atılmaz.
 */
export function sharedBusinessPath(
  pathname: string,
  search: string,
  referrer = "",
  origin = "",
): string | null {
  if (!BUSINESS_PATH.test(pathname)) return null;
  if (new URLSearchParams(search).has("v")) return pathname;
  let fromOutside = true;
  if (referrer && origin) {
    try {
      fromOutside = new URL(referrer).origin !== origin;
    } catch {
      fromOutside = true;
    }
  }
  return fromOutside ? pathname : null;
}

export function detectMobilePlatform(userAgent: string, maxTouchPoints = 0): MobilePlatform | null {
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  // iPadOS kendini Mac Safari gibi tanıtır; dokunmatik noktadan ayrılır.
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return null;
}

/**
 * Android: Chrome'un intent:// adresi. Uygulama yüklüyse onu açar, değilse
 * `browser_fallback_url` ile Google Play'e gider — tek adres iki durumu da
 * çözer.
 *
 * Neden /auth üzerinden: yayındaki Android uygulaması yalnızca
 * https://uygulamamcebimde.online/auth… adreslerini yakalıyor
 * (AndroidManifest intent-filter, MainActivity.httpsUrlForOAuthCallback).
 * /restoran/… doğrudan verilirse uygulama yüklü olsa bile Play'e düşerdi.
 * Giriş sayfası, oturum açıksa `redirect` ile işletme sayfasına geçer;
 * oturum yoksa girişten sonra oraya döner (post-login-intent beyaz listesi).
 */
export function androidOpenAppUrl(businessPath: string): string {
  const host = new URL(PRODUCTION_OAUTH_ORIGIN).host;
  const target = `/auth?redirect=${encodeURIComponent(businessPath)}`;
  return (
    `intent://${host}${target}#Intent;scheme=https;package=${ANDROID_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`
  );
}

/**
 * iOS: yayındaki iPhone uygulaması siteden gelen bağlantıları yakalamıyor
 * (Associated Domains / Universal Links yok); tarayıcı uygulamanın yüklü
 * olup olmadığını da bilemez. Bu yüzden App Store'a gidilir; uygulama
 * yüklüyse orada "Aç" düğmesi çıkar.
 */
export function storeUrlFor(platform: MobilePlatform, businessPath: string): string {
  return platform === "android" ? androidOpenAppUrl(businessPath) : APP_STORE_URL;
}

export const OPEN_IN_APP_ATTEMPT_KEY = "silvan_open_in_app_attempt";
