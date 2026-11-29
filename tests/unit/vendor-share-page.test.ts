import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: "İşletme panellerine hesabımı paylaş simgesi ve uzantısı
 * ekle. İşletmeler hesaplarını paylaşmak isterlerse o simgeye dokunup
 * istediği platformda paylaşım yapabilsin." İşletme panelinin üst çubuğuna,
 * "Sayfamı gör" düğmesinin yanına bir "Paylaş" düğmesi eklendi: Web Share
 * API'si destekleniyorsa cihazın kendi paylaşım penceresini (WhatsApp,
 * Instagram vb. dahil) açar; desteklemiyorsa (ör. masaüstü tarayıcı)
 * bağlantıyı panoya kopyalar.
 */
describe("işletme paneli: kendi sayfasını paylaşma düğmesi", () => {
  const page = read("src/routes/vendor.dashboard.tsx");

  it("başlıkta 'Paylaş' düğmesi, 'Sayfamı gör'ün hemen yanında", () => {
    const viewIdx = page.indexOf("Sayfamı gör");
    const shareButtonIdx = page.indexOf('<Share2 className="size-4" /> Paylaş');
    expect(viewIdx).toBeGreaterThan(-1);
    expect(shareButtonIdx).toBeGreaterThan(viewIdx);
    expect(shareButtonIdx - viewIdx).toBeLessThan(400);
  });

  it("Web Share API destekleniyorsa cihazın kendi paylaşım penceresi açılıyor (herhangi bir platforma)", () => {
    const start = page.indexOf("async function handleShareBusinessPage");
    const body = page.slice(start, page.indexOf("return (", start));
    expect(body).toContain("if (navigator.share) {");
    expect(body).toContain("await navigator.share(shareData)");
    // Kullanıcı paylaşım penceresini kapatırsa (AbortError) hata gösterilmez.
    expect(body).toContain('error.name === "AbortError"');
  });

  it("desteklenmiyorsa bağlantı panoya kopyalanıyor", () => {
    const start = page.indexOf("async function handleShareBusinessPage");
    const body = page.slice(start, page.indexOf("return (", start));
    expect(body).toContain("navigator.clipboard.writeText(url)");
    expect(body).toContain("kopyalandı");
  });

  it("paylaşılan bağlantı işletmenin kendi herkese açık sayfasına gidiyor", () => {
    const start = page.indexOf("async function handleShareBusinessPage");
    const body = page.slice(start, page.indexOf("return (", start));
    expect(body).toContain("`${PRODUCTION_OAUTH_ORIGIN}/restoran/${restaurant.slug}`");
  });
});
