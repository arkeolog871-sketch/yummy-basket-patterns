import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  businessShareDescription,
  businessShareImage,
  businessShareLink,
  businessSharePayload,
  businessShareUrl,
  shareTargetUrl,
} from "@/lib/share";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: paylaş simgesi işletme adının sonunda olsun, dokununca
 * (Instagram'ın paylaşım penceresi gibi) platform listesi açılsın ve
 * paylaşılan yerde yalnızca adres değil, sayfanın görseli/menüsü/iletişimi
 * görünsün.
 */
describe("işletme paylaşımı: adresler ve önizleme metni", () => {
  const business = {
    name: "SİMPİL YAYLIM HİNCİLİK",
    slug: "simpil-yaylim",
    tagline: "Hindi besi çiftliği. Canlı hindi Satışı",
    category: "Çiftlik",
    contact_phone: "0541 334 16 94",
    cover_image_url: "https://cdn.example.com/cover.jpg",
    logo_url: null,
  };

  it("bağlantı her zaman üretim alan adındaki işletme sayfasına gider", () => {
    expect(businessShareUrl("simpil-yaylim")).toBe(
      "https://uygulamamcebimde.online/restoran/simpil-yaylim",
    );
  });

  it("paylaşılan bağlantı işletme güncellenince değişiyor (WhatsApp eski önizlemeyi saklıyor)", () => {
    const before = businessShareLink({
      slug: "simpil-ciftligi",
      updated_at: "2026-11-29T07:00:00Z",
    });
    const after = businessShareLink({
      slug: "simpil-ciftligi",
      updated_at: "2026-11-29T07:13:06Z",
    });
    expect(before).toMatch(/^https:\/\/uygulamamcebimde\.online\/restoran\/simpil-ciftligi\?v=/);
    expect(after).not.toBe(before);
    expect(businessShareLink({ slug: "simpil-ciftligi" })).toBe(
      "https://uygulamamcebimde.online/restoran/simpil-ciftligi",
    );
    expect(
      businessSharePayload({ name: "X", slug: "x", updated_at: "2026-11-29T07:13:06Z" }).url,
    ).toContain("?v=");
  });

  it("önizleme açıklaması tanıtım + menüden örnekler + telefon içerir", () => {
    const description = businessShareDescription(business, [
      { name: "Dişi hindi" },
      { name: "Erkek hindi" },
      { name: "Hindi yumurtası" },
      { name: "Palaz" },
    ]);
    expect(description).toContain("Hindi besi çiftliği");
    expect(description).toContain("Ürünler: Dişi hindi, Erkek hindi, Hindi yumurtası ve 1 ürün daha");
    expect(description).toContain("Tel: 0541 334 16 94");
  });

  it("önizleme görseli: kapak, yoksa logo, o da yoksa uygulama simgesi", () => {
    expect(businessShareImage(business)).toBe("https://cdn.example.com/cover.jpg");
    expect(businessShareImage({ cover_image_url: null, logo_url: "https://x/logo.png" })).toBe(
      "https://x/logo.png",
    );
    expect(businessShareImage({ cover_image_url: null, logo_url: null })).toBe(
      "https://uygulamamcebimde.online/app-icon-512.png",
    );
  });

  it("veritabanındaki göreli görsel yolu tam adrese çevriliyor (WhatsApp/Facebook göreli adresi yok sayar)", () => {
    expect(
      businessShareImage({
        cover_image_url: "/api/public/media/business-images/a/b.png",
        logo_url: null,
      }),
    ).toBe("https://uygulamamcebimde.online/api/public/media/business-images/a/b.png");
  });

  it("platform adresleri doğru kodlanıyor", () => {
    const payload = businessSharePayload(business);
    expect(shareTargetUrl("whatsapp", payload)).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(shareTargetUrl("whatsapp", payload))).toContain(payload.url);
    expect(shareTargetUrl("telegram", payload)).toContain("https://t.me/share/url?url=");
    expect(shareTargetUrl("facebook", payload)).toContain("facebook.com/sharer/sharer.php?u=");
    expect(shareTargetUrl("x", payload)).toContain("https://x.com/intent/post?text=");
    expect(shareTargetUrl("sms", payload)).toMatch(/^sms:\?&body=/);
    expect(shareTargetUrl("email", payload)).toMatch(/^mailto:\?subject=/);
  });
});

describe("işletme paylaşımı: yerleşim, panel ve önizleme etiketleri", () => {
  const page = read("src/routes/restoran.$slug.tsx");
  const sheet = read("src/components/share/ShareSheet.tsx");

  it("paylaş düğmesi işletme adının hemen sonunda", () => {
    const h1 = page.indexOf('<h1 className="truncate text-3xl sm:text-4xl">');
    const button = page.indexOf("<ShareBusinessButton business={restaurant} />");
    expect(h1).toBeGreaterThan(-1);
    expect(button).toBeGreaterThan(h1);
    expect(button - h1).toBeLessThan(200);
  });

  it("önizleme görseli kapak fotoğrafı değil, sayfanın görünümü olan dikey kart", () => {
    expect(page).toContain("const image = businessShareCardUrl(business, items.length);");
    expect(page).not.toContain("businessShareImage(business)");
    expect(page).toContain(
      '{ property: "og:image:width", content: String(SHARE_CARD_SIZE.width) }',
    );
    expect(page).toContain(
      '{ property: "og:image:height", content: String(SHARE_CARD_SIZE.height) }',
    );
  });

  it("sayfa önizleme etiketleri (og/twitter) görsel, açıklama ve adres veriyor", () => {
    for (const key of [
      '"og:image"',
      '"og:url"',
      '"og:description"',
      '"twitter:card"',
      '"twitter:image"',
    ]) {
      expect(page).toContain(key);
    }
    expect(page).toContain("businessShareDescription(business, items)");
  });

  it("panel alttan açılan bir sayfa ve marka hedeflerini listeliyor", () => {
    expect(sheet).toContain('from "vaul"');
    for (const label of ["WhatsApp", "Instagram", "Telegram", "Facebook", "Mesajlar", "E-posta"]) {
      expect(sheet).toContain(`label: "${label}"`);
    }
  });

  it("Instagram her yerde görünüyor; sistem penceresi yoksa bağlantı kopyalanıp Instagram açılıyor", () => {
    expect(sheet).toContain("run: shareToInstagram,");
    const instagram = sheet.slice(sheet.indexOf("async function shareToInstagram()"));
    expect(instagram).toContain('await systemShare("com.instagram.android")');
    expect(instagram).toContain("await copyText(shareText)");
    expect(instagram).toContain('openTarget("https://www.instagram.com/")');
  });

  it("Android'de sistem paylaşım penceresi için yerel köprü, diğerlerinde Web Share kullanılıyor", () => {
    expect(sheet).toContain("native.shareText(payload.title, shareText, targetPackage)");
    expect(sheet).toContain("navigator.share({");
    const activity = read(
      "android-wrapper/app/src/main/java/online/uygulamamcebimde/app/MainActivity.java",
    );
    expect(activity).toContain(
      "public void shareText(final String subject, final String text, final String targetPackage)",
    );
    expect(activity).toContain('Intent.createChooser(send, "Paylaş")');
    expect(activity).toContain("SHARE_TARGET_PACKAGES.contains(targetPackage)");
  });

  it("işletme paneli de aynı paylaşım panelini kullanıyor", () => {
    const dashboard = read("src/routes/vendor.dashboard.tsx");
    expect(dashboard).toContain('<ShareBusinessButton business={restaurant} variant="pill" />');
    expect(dashboard).not.toContain("handleShareBusinessPage");
  });
});
