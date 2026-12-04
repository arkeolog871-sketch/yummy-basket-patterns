import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FOUNDER_SECTIONS,
  FOUNDER_SETTINGS_GROUPS,
  resolveFounderView,
  visibleFounderSections,
} from "@/lib/founder-nav";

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
    expect([...panelTabValues()].sort()).toEqual([...menuTabs].sort());
  });

  it("Ayarlar dört grup: görünüm, katalog, duyuru ve reklam, güvenlik", () => {
    expect(FOUNDER_SETTINGS_GROUPS.map((group) => group.title)).toEqual([
      "Site görünümü",
      "Katalog",
      "Duyuru ve reklam",
      "Güvenlik ve kayıtlar",
    ]);
  });

  it("bölge yöneticisi eskisi gibi yalnız işletme, menü, ürün ve sipariş sekmelerini görüyor", () => {
    const sections = visibleFounderSections(false);
    expect(sections.map((section) => section.id)).toEqual(["isletmeler", "siparisler"]);
    expect(sections.flatMap((section) => section.tabs.map((item) => item.id))).toEqual([
      "isletmeler",
      "basvurular",
      "kategoriler",
      "urunler",
      "toplu-urun",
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
