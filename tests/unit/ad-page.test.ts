import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AD_ACTION_TYPES,
  emptyAdvertisementDraft,
  parseAdvertisement,
  parsePublicBanner,
  sanitizeActionValue,
} from "@/lib/advertisements";
import { adPageTitle, adValidUntilLabel } from "@/lib/ad-page";
import { toWhatsAppHref } from "@/lib/phone";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");
const BUSINESS = "883a707d-6ab2-40ef-b95f-6c2365eaa00e";

describe("reklam türleri: İşletmeye git ve Reklam sayfası", () => {
  it("dört panel seçeneği + eski uygulama içi adres", () => {
    expect([...AD_ACTION_TYPES]).toEqual([
      "phone",
      "internal_route",
      "external_link",
      "business",
      "ad_page",
    ]);
  });

  it("İşletmeye git hedefi yalnız işletme kimliği", () => {
    expect(sanitizeActionValue("business", BUSINESS.toUpperCase())).toBe(BUSINESS);
    expect(sanitizeActionValue("business", "/restoran/med-elite")).toBe("");
    expect(sanitizeActionValue("ad_page", "herhangi")).toBe("/");
  });

  it("kayıt okunurken sayfa alanları ve bağlı işletme geliyor", () => {
    const ad = parseAdvertisement({
      id: "a1",
      title: ".",
      image_url: "/x.jpg",
      action_type: "ad_page",
      action_value: "/",
      business_id: BUSINESS,
      page_title: "Kış indirimi",
      page_body: "Satır 1\nSatır 2",
      page_phone: "0532 000 00 00",
      page_whatsapp: "",
      page_website: "https://ornek.com/",
    });
    expect(ad?.action_type).toBe("ad_page");
    expect(ad?.business_id).toBe(BUSINESS);
    expect(ad?.page_body).toBe("Satır 1\nSatır 2");
    expect(ad?.page_website).toBe("https://ornek.com/");
    expect(
      parseAdvertisement({ id: "a2", image_url: "/x.jpg", business_id: "kotu" })?.business_id,
    ).toBe(null);
  });

  it("yeni reklam varsayılanı İşletmeye git", () => {
    expect(emptyAdvertisementDraft().action_type).toBe("business");
  });

  it("eski istemci bilinmeyen türü uygulama içi adres sayıyor (geri uyum)", () => {
    const banner = parsePublicBanner({
      id: "b1",
      image_url: "/x.jpg",
      action_type: "internal_route",
      action_value: "/restoran/med-elite",
    });
    expect(banner?.action_value).toBe("/restoran/med-elite");
  });
});

describe("reklam sayfası", () => {
  it("başlık: sayfa başlığı, yoksa okunur görsel başlığı, yoksa reklamveren", () => {
    expect(adPageTitle({ page_title: "Kış indirimi", title: ".", client_name: "Med" })).toBe(
      "Kış indirimi",
    );
    expect(adPageTitle({ page_title: "", title: ".", client_name: "Med Elite" })).toBe("Med Elite");
    expect(adPageTitle({ page_title: "", title: "", client_name: "" })).toBe("Kampanya");
  });

  it("geçerlilik etiketi İstanbul saatiyle", () => {
    // UTC 31 Aralık 22:00 = İstanbul 1 Ocak 01:00.
    expect(adValidUntilLabel("2026-12-31T22:00:00Z")).toBe("1 Ocak tarihine kadar geçerli");
    expect(adValidUntilLabel("kotu")).toBe(null);
  });

  it("WhatsApp bağlantısı Türkiye numarasını uluslararası biçime çeviriyor", () => {
    expect(toWhatsAppHref("0532 000 00 00")).toBe("https://wa.me/905320000000");
    expect(toWhatsAppHref("+90 532 000 00 00")).toBe("https://wa.me/905320000000");
    expect(toWhatsAppHref("123")).toBe(null);
  });

  it("sayfa yalnız yayındaki 'Reklam sayfası' türünü gösteriyor, reklamveren bilgisi dışarı çıkmıyor", () => {
    const fn = read("src/lib/ad-page.functions.ts");
    expect(fn).toContain('.eq("action_type", "ad_page")');
    expect(fn).toContain('.eq("is_active", true)');
    expect(fn).toContain('.lte("start_date", now)');
    expect(fn).toContain('.gt("end_date", now)');
    expect(fn).not.toMatch(/select\([^)]*client_phone/);
    expect(fn).not.toMatch(/select\([^)]*click_count/);
    // Gizli işletmeye bağlantı verilmez.
    expect(fn).toContain("if (row && row.is_active)");
  });

  it("sayfa kayıt duvarının dışında (paylaşılan bağlantı hesapsız da açılır)", () => {
    const gate = read("src/components/auth/HomeAuthGate.tsx");
    expect(gate).not.toContain('"/reklam');
  });

  it("boş düğme gösterilmiyor; önizlemede düğmeler çalışmıyor", () => {
    const view = read("src/components/ads/AdPageView.tsx");
    expect(view).toContain("candidates.filter((action): action is Action => action !== null)");
    expect(view).toContain("if (!preview) fn();");
  });
});

describe("veritabanı ve ana sayfa akışı", () => {
  const sql = read("supabase/migrations/20261205120000_ad_business_and_page.sql");

  it("yeni türler ve alanlar tekrar çalıştırılabilir göçle ekleniyor", () => {
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'business'");
    expect(sql).toContain("ADD VALUE IF NOT EXISTS 'ad_page'");
    expect(sql).toContain(
      "ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL",
    );
  });

  it("ana sayfa akışı yeni türleri hazır yolla 'internal_route' olarak veriyor", () => {
    expect(sql).toContain("THEN 'internal_route'::public.advertisement_action_type");
    expect(sql).toContain("CASE WHEN r.is_active IS TRUE THEN '/restoran/' || r.slug ELSE '/' END");
    expect(sql).toContain("WHEN 'ad_page' THEN '/reklam/' || a.id::text");
  });

  it("kayıt: İşletmeye git seçili işletme ister, Reklam sayfası başlık ister", () => {
    const server = read("src/lib/advertisements-upload.server.ts");
    expect(server).toContain('"Listeden bir işletme seçin."');
    expect(server).toContain('"Reklam sayfası için bir başlık girin."');
    // Telefon / harici bağlantıda işletme bağı tutulmaz.
    expect(server).toContain(
      'business_id: actionType === "business" || actionType === "ad_page" ? businessId : null',
    );
  });

  it("panel: dört seçenek kutusu ve listeden işletme seçimi", () => {
    const panel = read("src/components/founder/AdsPanel.tsx");
    for (const type of ["phone", "business", "external_link", "ad_page"]) {
      expect(panel).toContain(`type: "${type}"`);
    }
    expect(panel).toContain("<BusinessPicker");
    expect(panel).toContain("<AdPageView");
    expect(panel).not.toContain('<option value="internal_route">');
  });
});

describe("harici bağlantı kendi sitemizse uygulama içinde açılıyor", () => {
  it("kendi alan adı → uygulama içi yol", async () => {
    const { ownSitePath } = await import("@/lib/advertisements");
    expect(ownSitePath("https://uygulamamcebimde.online/isletme-basvuru")).toBe("/isletme-basvuru");
    expect(ownSitePath("https://www.uygulamamcebimde.online/restoranlar?kategori=yemek")).toBe(
      "/restoranlar?kategori=yemek",
    );
    expect(ownSitePath("https://ornek.com/isletme-basvuru")).toBe(null);
    expect(ownSitePath("https://localhost:5199/x", "localhost")).toBe("/x");
    expect(ownSitePath("javascript:alert(1)")).toBe(null);
  });

  it("reklama dokununca kendi sayfamıza uygulama içinden gidiliyor", () => {
    const slider = read("src/components/home/HeroBannerSlider.tsx");
    expect(slider).toContain("const own = ownSitePath(value, window.location.hostname);");
  });
});
