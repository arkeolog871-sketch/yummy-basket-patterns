import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FOUNDER_SECTIONS,
  FOUNDER_BUSINESS_TABS,
  FOUNDER_SETTINGS_GROUPS,
  resolveBusinessTab,
  resolveFounderView,
  visibleFounderSections,
} from "@/lib/founder-nav";
import { PLATFORM_WHATSAPP_ACTIVE } from "@/lib/whatsapp";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

/** Paneldeki içeriklerin (TabsContent) değerleri: hiçbiri menüden düşmemeli. */
function panelTabValues(): string[] {
  const route = read("src/routes/kurucu.tsx");
  return [...route.matchAll(/<TabsContent value="([^"]+)"/g)].map((match) => match[1]!);
}

describe("sayfa yöneticisi paneli: 5 bölümlü gezinme", () => {
  it("5 ana bölüm: Bugün, İşletmeler, Siparişler, Kullanıcılar, Ayarlar", () => {
    expect(FOUNDER_SECTIONS.map((section) => section.label)).toEqual([
      "Bugün",
      "İşletmeler",
      "Siparişler",
      "Kullanıcılar",
      "Ayarlar",
    ]);
  });

  it("her panel içeriği tam olarak bir bölümde ve hiçbiri kaybolmadı", () => {
    const menuTabs = FOUNDER_SECTIONS.flatMap((section) => section.tabs.map((item) => item.id));
    expect(new Set(menuTabs).size).toBe(menuTabs.length);
    // 0850 hattı pasifken WhatsApp gelen kutusu panelde duruyor ama menüde yok.
    const hidden = PLATFORM_WHATSAPP_ACTIVE ? [] : ["whatsapp"];
    expect([...panelTabValues()].sort()).toEqual([...menuTabs, ...hidden].sort());
  });

  it("Ayarlar grupları: görünüm, katalog, reklam, yetkili bildirimleri, güvenlik (duyuru sekmesi kaldırıldı)", () => {
    expect(FOUNDER_SETTINGS_GROUPS.map((group) => group.title)).toEqual([
      "Site görünümü",
      "Katalog",
      "Reklam",
      "Bildirimler",
      "Güvenlik ve kayıtlar",
    ]);
  });

  it("bölge yöneticisi yalnız işletme ve sipariş bölümlerini görüyor", () => {
    const sections = visibleFounderSections(false);
    expect(sections.map((section) => section.id)).toEqual(["isletmeler", "siparisler"]);
    expect(sections.flatMap((section) => section.tabs.map((item) => item.id))).toEqual([
      "isletmeler",
      "basvurular",
      "siparisler",
    ]);
  });

  it("açılış: sahip Bugün'de, bölge yöneticisi İşletmeler'de", () => {
    expect(resolveFounderView({}, true)).toEqual({ section: "bugun", tab: null });
    expect(resolveFounderView({}, false)).toEqual({ section: "isletmeler", tab: "isletmeler" });
  });

  it("Ayarlar sekmesiz açılınca liste, sekmeyle açılınca o sayfa", () => {
    expect(resolveFounderView({ bolum: "ayarlar" }, true)).toEqual({
      section: "ayarlar",
      tab: null,
    });
    expect(resolveFounderView({ bolum: "ayarlar", sekme: "tipografi" }, true)).toEqual({
      section: "ayarlar",
      tab: "tipografi",
    });
  });

  it("bölümün ilk sekmesi varsayılan; yanlış eşleşme düzeltiliyor", () => {
    expect(resolveFounderView({ bolum: "kullanicilar" }, true).tab).toBe("kullanicilar");
    expect(resolveFounderView({ bolum: "isletmeler", sekme: "tipografi" }, true)).toEqual({
      section: "isletmeler",
      tab: "isletmeler",
    });
    // Eski tarz yalnız sekmeli bağlantı doğru bölüme gider.
    expect(resolveFounderView({ sekme: "hatalar" }, true)).toEqual({
      section: "ayarlar",
      tab: "hatalar",
    });
  });

  it("bölge yöneticisi adresi değiştirerek sahip bölümlerine giremiyor", () => {
    expect(resolveFounderView({ bolum: "ayarlar", sekme: "guvenlik" }, false).section).toBe(
      "isletmeler",
    );
    expect(resolveFounderView({ sekme: "kullanicilar" }, false).tab).toBe("isletmeler");
  });

  it("panel bölümü adreste tutuyor (geri tuşu) ve eski sekme şeridi kalktı", () => {
    const route = read("src/routes/kurucu.tsx");
    expect(route).toContain("validateSearch");
    expect(route).toContain("<FounderSectionNav");
    expect(route).not.toContain("TabsTrigger");
  });
});

describe("işletme sayfası: bir işletmenin her şeyi tek yerde", () => {
  const route = read("src/routes/kurucu.tsx");

  it("alt sekmeler: Bilgiler, Menü, Ürünler, Toplu ürün, Bildirim", () => {
    expect(FOUNDER_BUSINESS_TABS.map((item) => item.label)).toEqual([
      "Bilgiler",
      "Menü",
      "Ürünler",
      "Toplu ürün",
      "Panel hesabı",
    ]);
  });

  it("bilinmeyen alt sekme Bilgiler'e düşüyor", () => {
    expect(resolveBusinessTab(undefined)).toBe("bilgiler");
    expect(resolveBusinessTab("kullanicilar")).toBe("bilgiler");
    expect(resolveBusinessTab("toplu")).toBe("toplu");
  });

  it("açık işletme ve alt sekme adreste (geri tuşu, yenileme)", () => {
    expect(route).toMatch(/isletme\?: string/);
    expect(route).toMatch(/alt\?: string/);
    expect(route).toContain("tab={resolveBusinessTab(search.alt)}");
  });

  it("menü, ürün, toplu ürün ve bildirim paneli işletmeyi yeniden sormuyor", () => {
    expect(route).not.toContain("<BusinessSelect");
    expect(route).toContain("<MenuCategoryPanel restaurantId={openBusinessId}");
    expect(route).toContain("<MenuItemPanel restaurantId={openBusinessId}");
    expect(route).toContain("<BulkProductPanel restaurantId={openBusinessId} />");
    expect(route).toContain("<VendorAccountLinkPanel restaurantId={openBusinessId} />");
  });

  it("listede işletmeye dokununca sayfası açılıyor; yeni işletme ayrı formda", () => {
    expect(route).toContain("onOpen={(id) => openBusiness({ id })}");
    expect(route).toContain("onCreate={() => openBusiness({ create: true })}");
    expect(route).toContain('view={creatingBusiness ? { kind: "create" } : { kind: "list" }}');
  });

  it("bulunamayan ya da yetki dışı işletme için boş form değil uyarı çıkıyor", () => {
    expect(route).toContain("İşletme bulunamadı. Silinmiş ya da yetkiniz dışında olabilir.");
  });
});
