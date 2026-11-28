import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

/**
 * Bu uygulamada oturum yalnızca tarayıcıda (localStorage) tutulur; sunucu
 * ilk HTML yanıtını hazırlarken bir oturum olup olmadığını DOĞRUDAN bilemez.
 * Bu çerez bir GÜVENLİK SINIRI DEĞİLDİR — yalnızca "bu tarayıcıda büyük
 * ihtimalle bir oturum var" ipucudur. Yükleyiciler (route loader) bunu,
 * anasayfa/restoran listesi verisini sunucu tarafında önceden çekip HTML'e
 * gömüp gömmeyeceğine karar vermek için kullanır: ipucu yoksa (anonim
 * ziyaretçi, curl, çerezsiz tarayıcı) veri sunucuda hiç çekilmez — yalnızca
 * HomeAuthGate kayıt kontrolünü geçtikten SONRA, istemci tarafında yüklenir.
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

/**
 * Yalnızca bir route loader'ında kullanılmak için: sunucuda çalışırken
 * oturum ipucu yoksa true döner (loader toplu veriyi çekmeden geçer).
 * İstemci tarafında (SPA içi gezinme) her zaman false — veri zaten yalnızca
 * tarayıcıya gidiyor, HTML'e gömülmüyor, ipucuna bakmaya gerek yok.
 */
export const skipEagerServerFetch = createIsomorphicFn()
  .server(() => {
    try {
      return getCookie(SESSION_HINT_COOKIE) !== "1";
    } catch {
      return false;
    }
  })
  .client(() => false);
