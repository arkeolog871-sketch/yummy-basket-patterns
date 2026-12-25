import { describe, expect, it } from "vitest";
import {
  VENDOR_PAGES,
  VENDOR_SECTIONS,
  productSaleStatus,
  resolveVendorView,
  vendorPagesOf,
  vendorTasks,
  profileCompleteness,
  vendorToneClass,
} from "@/lib/vendor-panel";

describe("işletme paneli düzeni", () => {
  it("beş ana bölüm var ve her sayfa bir bölüme bağlı", () => {
    expect(VENDOR_SECTIONS.map((section) => section.id)).toEqual([
      "ozet",
      "siparisler",
      "urunler",
      "isletmem",
      "hesap",
    ]);
    const sectionIds = new Set(VENDOR_SECTIONS.map((section) => section.id));
    for (const page of VENDOR_PAGES) expect(sectionIds.has(page.section)).toBe(true);
    expect(vendorPagesOf("isletmem").map((page) => page.id)).toEqual([
      "gorseller",
      "bilgiler",
      "kimlik",
    ]);
  });

  it("0850 hattı pasifken bildirim sayfası listede yok", () => {
    expect(VENDOR_PAGES.some((page) => page.id === "bildirim")).toBe(false);
  });

  it("adres geçersizse Özet açılır; sayfa yalnız kendi bölümünde açılır", () => {
    expect(resolveVendorView({})).toEqual({ section: "ozet", page: null });
    expect(resolveVendorView({ bolum: "yok" }).section).toBe("ozet");
    expect(resolveVendorView({ bolum: "isletmem", sayfa: "bilgiler" }).page?.id).toBe("bilgiler");
    expect(resolveVendorView({ bolum: "hesap", sayfa: "bilgiler" }).page).toBeNull();
  });
});

describe("ürün satış durumu", () => {
  it("aynı cümle aynı renk, farklı cümle farklı renk", () => {
    const onSale = productSaleStatus(true, 5);
    const soldOut = productSaleStatus(true, 0);
    const closed = productSaleStatus(false, 5);
    expect([onSale.label, soldOut.label, closed.label]).toEqual([
      "Satışta",
      "Tükendi — sipariş alınamaz",
      "Satışa kapalı",
    ]);
    expect(productSaleStatus(false, 0)).toEqual(closed);
    expect(productSaleStatus(true, null)).toEqual(soldOut);
    const classes = [onSale, soldOut, closed].map((status) => vendorToneClass(status.tone));
    expect(new Set(classes).size).toBe(3);
  });
});

describe("yapılacaklar", () => {
  it("eksik yoksa boş liste döner", () => {
    expect(
      vendorTasks({
        newOrders: 0,
        productCount: 4,
        soldOutCount: 0,
        hasHours: true,
        hasLogo: true,
        hasCover: true,
      }),
    ).toEqual([]);
  });

  it("yalnız gerçekten eksik olanlar listelenir ve doğru sayfaya götürür", () => {
    const tasks = vendorTasks({
      newOrders: 2,
      productCount: 0,
      soldOutCount: 0,
      hasHours: false,
      hasLogo: false,
      hasCover: false,
    });
    expect(tasks.map((task) => task.key)).toEqual([
      "yeni-siparis",
      "urun-yok",
      "saat-yok",
      "logo-yok",
      "kapak-yok",
    ]);
    expect(tasks[4]?.target).toEqual({ section: "isletmem", page: "gorseller" });
    expect(tasks[0]?.title).toBe("2 yeni sipariş");
    expect(tasks[2]?.target).toEqual({ section: "isletmem", page: "bilgiler" });
    expect(tasks[3]?.target).toEqual({ section: "isletmem", page: "gorseller" });
  });
});

describe("profil doluluğu", () => {
  it("dört adımın tamamlanan oranını yüzde olarak verir", () => {
    const half = profileCompleteness({
      hasLogo: true,
      hasCover: false,
      hasHours: true,
      productCount: 0,
    });
    expect(half.percent).toBe(50);
    expect(half.done).toBe(2);
    expect(half.steps.filter((step) => !step.done).map((step) => step.key)).toEqual([
      "kapak",
      "urun",
    ]);
    expect(
      profileCompleteness({ hasLogo: true, hasCover: true, hasHours: true, productCount: 3 })
        .percent,
    ).toBe(100);
    expect(
      profileCompleteness({ hasLogo: false, hasCover: false, hasHours: false, productCount: 0 })
        .percent,
    ).toBe(0);
  });
});
