/**
 * Sistem hata kaydını gerçek hatalara ayırmak için süzgeçler.
 *
 * Kayıt, kurucunun "sistem hataları" ekranında okunuyor. Hata olmayan
 * olaylar (bot ziyaretleri, başka uygulamaların sayfaya enjekte ettiği
 * betikler, kullanıcının bilerek vazgeçmesi) oraya düşünce gerçek hatalar
 * kalabalıkta kayboluyordu.
 */

/** Arama motoru ve tarayıcı botları: kullanıcı değiller, hataları kullanıcıyı etkilemez. */
const BOT_USER_AGENT =
  /bot\b|bot\/|crawler|spider|crawling|slurp|dataprovider|headlesschrome|lighthouse|facebookexternalhit|embedly|python-requests|curl\/|wget\//i;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  return Boolean(userAgent && BOT_USER_AGENT.test(userAgent));
}

/**
 * Bizim kodumuzdan gelmeyen tarayıcı hataları.
 * - `_pcmBridgeCallbackHandler`: Facebook/Instagram'ın iPhone'daki uygulama
 *   içi tarayıcısının sayfaya eklediği ölçüm betiği.
 * - "Script error.": başka bir alan adındaki betiğin, ayrıntısı tarayıcı
 *   tarafından gizlenmiş hatası; bizim betiklerimiz aynı alan adından geliyor.
 */
const FOREIGN_CLIENT_ERRORS = [/_pcmBridgeCallbackHandler/, /^Script error\.?$/i];

export function isForeignClientError(message: string | null | undefined): boolean {
  const text = (message ?? "").trim();
  return FOREIGN_CLIENT_ERRORS.some((pattern) => pattern.test(text));
}

/**
 * Android'de Google hesap seçiminden vazgeçme.
 *
 * Play Services her iptali "[16]" koduyla bildiriyor; hesabın yeniden
 * doğrulanması gerektiğinde gelen mesaj ise "[16] Account reauth failed".
 * Uygulama ikisini ayırt etmeden "[16]" gördüğü her durumu hesap sorunu
 * sayıp web'e bildiriyordu. Sonuç: vazgeçen kullanıcıya "hesabınızı yeniden
 * doğrulayın" uyarısı çıkıyor, tarayıcıdan giriş açılıyor ve olay hata
 * olarak kaydediliyordu. "Cancelled by user" gerçek vazgeçmedir.
 *
 * YAŞANDI (5 Aralık 2026): hesap ekleme ekranından geri dönen kullanıcı için
 * Play Services "[16] User cancelled during add account flow and accounts
 * were present." dedi; yalnız "cancelled by user" aranıyordu, vazgeçme hata
 * kaydına düştü ve kullanıcı "yeniden doğrulayın" uyarısıyla tarayıcıya atıldı.
 * İki söyleyiş de vazgeçmedir; "reauth" geçen mesaj değildir.
 */
export function isUserCancelledGoogleSignIn(reason: string | null | undefined): boolean {
  const text = reason ?? "";
  return /cancel(?:l)?ed by user|user cancel(?:l)?ed/i.test(text) && !/reauth/i.test(text);
}

/**
 * Hata kaydında gizlenecek e-posta adresi. Alan adı harfle biten bir uzantı
 * ister: "leaflet@1.9.4/dist" gibi paket sürümleri e-posta sanılıp yığın izi
 * "[EPOSTA]/dist/leaflet.js" diye okunmaz hale geliyordu.
 */
export const EMAIL_IN_TEXT = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi;
