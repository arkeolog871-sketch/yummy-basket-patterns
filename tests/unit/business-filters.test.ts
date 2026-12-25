import { describe, expect, it } from "vitest";
import { matchesQuickFilters, takesOrders } from "@/lib/business-filters";

// 12:00 Türkiye saati
const noon = new Date("2026-12-25T09:00:00Z");

describe("işletme listesi hızlı süzgeçleri", () => {
  const shop = { opens_at: "09:00", closes_at: "18:00", has_products: true };

  it("süzgeç seçilmemişse her işletme listelenir", () => {
    expect(matchesQuickFilters({ opens_at: "20:00", closes_at: "23:00" }, {}, noon)).toBe(true);
  });

  it("'Şu an açık' çalışma saati dışındaki işletmeyi çıkarır", () => {
    expect(matchesQuickFilters(shop, { acik: true }, noon)).toBe(true);
    expect(
      matchesQuickFilters({ opens_at: "20:00", closes_at: "23:00" }, { acik: true }, noon),
    ).toBe(false);
  });

  it("'Sipariş alır' vitrini boş ya da yalnız yerinde hizmet veren işletmeyi çıkarır", () => {
    expect(takesOrders(shop)).toBe(true);
    expect(takesOrders({ has_products: false })).toBe(false);
    expect(takesOrders({ has_products: true, onsite_only: true })).toBe(false);
    expect(matchesQuickFilters({ has_products: false }, { siparis: true }, noon)).toBe(false);
  });

  it("'Adrese gelir' yalnız iş yeri olmayan işletmeleri bırakır", () => {
    expect(matchesQuickFilters({ mobile_service: true }, { adres: true }, noon)).toBe(true);
    expect(matchesQuickFilters(shop, { adres: true }, noon)).toBe(false);
  });

  it("birden çok süzgeç birlikte uygulanır", () => {
    expect(
      matchesQuickFilters({ ...shop, mobile_service: true }, { acik: true, adres: true }, noon),
    ).toBe(true);
    expect(matchesQuickFilters(shop, { acik: true, adres: true }, noon)).toBe(false);
  });
});
