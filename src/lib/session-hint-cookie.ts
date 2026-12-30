/**
 * Bu uygulamada oturum yalnızca tarayıcıda (localStorage) tutulur; sunucu
 * ilk HTML yanıtını hazırlarken bir oturum olup olmadığını DOĞRUDAN bilemez.
 * Bu çerez bir GÜVENLİK SINIRI DEĞİLDİR — yalnızca "bu tarayıcıda büyük
 * ihtimalle bir oturum var" ipucudur. İşletme listeleri artık hiç sunucu
 * HTML'ine gömülmez; yalnız tarayıcıda, bölge belli olunca istenir.
 *
 * Gerçek erişim kontrolü zaten HomeAuthGate'te (istemci) ve her sunucu
 * fonksiyonunun kendi yetki kontrolünde; bu çerez yalnızca "işletme
 * rehberi" gibi halka açık (ad/kategori/fiyat) verinin sunucu yanıtına
 * gereksiz yere gömülmesini azaltır.
 */
export const SESSION_HINT_COOKIE = "silvan_has_session";

export function writeSessionHintCookie(hasSession: boolean): void {
  if (typeof document === "undefined") return;
  try {
    document.cookie = hasSession
      ? `${SESSION_HINT_COOKIE}=1; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`
      : `${SESSION_HINT_COOKIE}=; path=/; max-age=0; samesite=lax`;
  } catch {
    /* gizli sekme vb. */
  }
}
