import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * YAŞANDI: HomeAuthGate anasayfayı istemci tarafında doğru şekilde
 * kilitliyordu (anonim ziyaretçi "Yükleniyor" görüp /auth'a yönlendiriliyor)
 * ama anasayfa/restoranlar rotalarının sunucu yükleyicisi (loader) TÜM
 * işletme listesini her isteğe eşit şekilde çekip sayfanın ilk HTML
 * yanıtına gömüyordu — gösterilen arayüz kilitliydi ama ham HTTP yanıtı
 * (curl, "sayfa kaynağını görüntüle") kayıt olmadan hâlâ okunabiliyordu.
 * Bu uygulamada oturum yalnızca tarayıcıda (localStorage) tutulduğu için
 * sunucu gerçek bir oturum çerezi okuyamıyor; bu yüzden yalnızca bir İPUCU
 * çerezi kullanılıyor — güvenlik sınırı değil, sunucunun veriyi gömüp
 * gömmeyeceğine karar vermesi için.
 */
describe("sunucu yanıtına gömülen işletme verisi: oturum ipucu olmadan asla", () => {
  const sessionHint = read("src/lib/session-hint-cookie.ts");
  const useAuth = read("src/hooks/useAuth.tsx");
  const index = read("src/routes/index.tsx");
  const restoranlar = read("src/routes/restoranlar.tsx");

  it("ipucu çerezi yalnızca bir SSR optimizasyonu, güvenlik sınırı değil (dokümante edilmiş)", () => {
    expect(sessionHint).toContain("GÜVENLİK SINIRI DEĞİLDİR");
    expect(sessionHint).toContain("export const SESSION_HINT_COOKIE");
  });

  it("sunucu tarafı kontrol createIsomorphicFn ile yapılıyor (dinamik import değil — bundler istemciye sızdırmayı derleme zamanında reddeder)", () => {
    expect(sessionHint).toContain('from "@tanstack/react-start"');
    expect(sessionHint).toContain("export const skipEagerServerFetch = createIsomorphicFn()");
    // Hız: liste sunucuda hiç çekilmiyor (kayıt duvarı zaten SSR'da
    // "Yükleniyor…" basıyor); ilk yanıt veritabanını beklemiyor.
    expect(sessionHint).toContain(".server(() => true)");
    // İstemci tarafında ipucuna bakmaya gerek yok: veri zaten yalnızca
    // tarayıcıya gidiyor, HTML'e gömülmüyor.
    expect(sessionHint).toContain(".client(() => false)");
  });

  it("oturum değiştikçe (giriş/çıkış) ipucu çerezi yazılıyor", () => {
    expect(useAuth).toContain("writeSessionHintCookie(Boolean(nextSession))");
    expect(useAuth).toContain("writeSessionHintCookie(Boolean(current.session))");
  });

  it("anasayfa ve restoran listesi yükleyicileri, ipucu yoksa toplu veriyi hiç çekmiyor", () => {
    expect(index).toContain(
      "if (skipEagerServerFetch()) return { businesses: undefined, loadedAt: 0 };",
    );
    expect(restoranlar).toContain("if (skipEagerServerFetch()) return;");
  });
});
