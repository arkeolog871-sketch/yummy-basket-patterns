import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appSharePayload,
  APP_SHARE_IMAGE,
  APP_SHARE_URL,
  businessSharePayload,
  businessSlugFromPath,
} from "@/lib/share";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/**
 * Kullanıcı isteği: işletme sayfasındaki paylaşım mantığının aynısı ana
 * sayfada da olsun; üst menüdeki metin ayarları (T) kaldırılıp yerine paylaş
 * simgesi gelsin.
 */
describe("üst menü: uygulamayı paylaş", () => {
  it("metin ayarları düğmesi yerine paylaş düğmesi var", () => {
    const header = read("src/components/layout/Header.tsx");
    expect(header).toContain("<ShareAppButton />");
    expect(header).not.toContain("<TextPrefsPanel />");
  });

  it("işletme sayfasıyla aynı paylaşım panelini kullanıyor", () => {
    const button = read("src/components/share/ShareAppButton.tsx");
    expect(button).toContain("<ShareSheet");
    expect(button).toContain("payload={appSharePayload()}");
  });

  it("paylaşılan bağlantı akıllı indirme adresi, önizlemesi zengin", () => {
    expect(appSharePayload().url).toBe("https://uygulamamcebimde.online/uygulama");
    expect(APP_SHARE_URL).toBe("https://uygulamamcebimde.online/uygulama");
    expect(APP_SHARE_IMAGE).toMatch(/^https:\/\/uygulamamcebimde\.online\/share\/.+\.jpg$/);
    const page = read("src/routes/uygulama.tsx");
    expect(page).toContain('{ property: "og:image", content: APP_SHARE_IMAGE }');
    expect(page).toContain('{ property: "og:description", content: APP_SHARE_DESCRIPTION }');
  });
});

/**
 * Kullanıcı isteği: işletme sayfasından paylaşınca ana sayfa paylaşımından
 * farklı olarak işletmenin kapak görseli ve iletişim bilgileri görünsün.
 * Üst menüdeki düğme işletme sayfasında uygulamayı değil işletmeyi paylaşıyor.
 */
describe("üst menü: işletme sayfasında işletmeyi paylaş", () => {
  it("yalnız işletme sayfası adresinden slug çıkarılıyor", () => {
    expect(businessSlugFromPath("/restoran/kahve-diyari")).toBe("kahve-diyari");
    expect(businessSlugFromPath("/restoran/kahve-diyari/")).toBe("kahve-diyari");
    expect(businessSlugFromPath("/restoran/%C3%A7ay-evi")).toBe("çay-evi");
    expect(businessSlugFromPath("/")).toBeNull();
    expect(businessSlugFromPath("/restoranlar")).toBeNull();
    expect(businessSlugFromPath("/restoran/x/yorumlar")).toBeNull();
  });

  it("işletme sayfasında işletmenin bağlantısı ve kart görseli paylaşılıyor", () => {
    const button = read("src/components/share/ShareAppButton.tsx");
    expect(button).toContain("payload={businessSharePayload(business)}");
    expect(button).toContain("previewImage={businessShareImage(business)}");
    // Sayfanın kendi sorgusu: ek istek yok.
    expect(button).toContain("restaurantDetailQuery(slug");
    const payload = businessSharePayload({
      name: "Kahve diyarı",
      slug: "kahve-diyari",
      contact_phone: "05449760403",
    });
    expect(payload.url).toMatch(/^https:\/\/uygulamamcebimde\.online\/restoran\/kahve-diyari/);
    expect(payload.url).not.toContain(".online/uygulama");
  });
});
