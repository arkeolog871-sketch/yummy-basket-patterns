import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIST_PAGE_SIZE, buildHomeFeed, pageOf, selectBusinesses, toPin } from "@/lib/catalog-list";
import {
  CATALOG_TTL_MS,
  loadActiveCatalog,
  resetCatalogCacheForTests,
} from "@/lib/catalog-list.server";
import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";
import { hasDirections, locationLabel } from "@/lib/maps";

const db = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, requests: 0 }));
vi.mock("@/lib/catalog.server", () => ({
  createPublicClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        limit: () => query,
        order: () => query,
        range: async (from: number, to: number) => {
          db.requests += 1;
          return { data: db.rows.slice(from, to + 1), error: null };
        },
      };
      return query;
    },
  }),
}));

const SECTORS = ["yemek", "kafe", "market", "taksi", "giyim", "tesisat"];
function make(index: number, district: string): RestaurantSummary {
  return {
    id: `${district}-${index}`,
    slug: `${district}-${index}`,
    name: `İşletme ${index}`,
    tagline: "Kısa tanıtım metni, müşterinin kartta gördüğü satır",
    category: "Restoran",
    sector: SECTORS[index % SECTORS.length]!,
    cuisines: [],
    rating: 5,
    review_count: 0,
    delivery_fee: 0,
    delivery_minutes: 30,
    min_order: 0,
    cover_image_url: `/api/public/media/business-images/${district}/${index}.jpg`,
    address: "Uzun bir açık adres satırı No: 1",
    latitude: 38.1,
    longitude: 41.1,
    maps_url: "https://maps.example/x",
    city: "Diyarbakır",
    district,
  };
}
const many = (count: number, district: string) =>
  Array.from({ length: count }, (_, index) => make(index, district));
const silvan = { city: "DİYARBAKIR", district: "SİLVAN" };
const bytes = (value: unknown) => JSON.stringify(value).length;

describe("müşteriye yalnız ekranda gereken kadarı gider", () => {
  it("başka bölgelere binlerce işletme eklenmesi ana sayfayı büyütmez", () => {
    const small = buildHomeFeed(many(60, "Silvan"), silvan);
    const large = buildHomeFeed([...many(60, "Silvan"), ...many(5000, "Ergani")], silvan);
    expect(large).toEqual(small);
  });

  it("öne çıkanlar bölgeye bakmadan her yerde aynı işletmeler ve aynı sırayla gelir", () => {
    const pick = (row: RestaurantSummary, id: string) => ({ ...row, id, is_featured: true });
    const rows = [
      pick(many(1, "Sur")[0]!, "sur"),
      ...many(3, "Silvan"),
      pick(many(1, "Silvan")[0]!, "silvan"),
    ];
    for (const district of ["Silvan", "Sur", "Ergani"]) {
      const feed = buildHomeFeed(rows, { city: "Diyarbakır", district });
      expect(feed.featured.map((row) => row.id)).toEqual(["sur", "silvan"]);
    }
    // Raflar bölgeye bağlı kalır.
    expect(buildHomeFeed(rows, silvan).total).toBe(4);
  });

  it("aynı bölge on kat büyüse de ana sayfa ve liste sayfası sınırı aşmaz", () => {
    const rows = many(2000, "Silvan");
    const feed = buildHomeFeed(rows, silvan);
    expect(feed.total).toBe(2000);
    for (const shelf of Object.values(feed.shelves)) expect(shelf.items).toHaveLength(8);
    // Hız sınırı: kategori başına 8 kart. Aşılırsa liste yeniden ağırlaşmış demektir.
    expect(bytes(feed)).toBeLessThan(SECTORS.length * 8 * 700);
    expect(bytes(pageOf(rows, 0))).toBeLessThan(LIST_PAGE_SIZE * 700);
  });

  it("sayfalar listenin tamamını atlamadan ve tekrarsız verir", () => {
    const rows = many(45, "Silvan");
    const seen: string[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const page = pageOf(rows, offset);
      expect(page.total).toBe(45);
      seen.push(...page.items.map((row) => row.id));
      offset = page.nextOffset;
    }
    expect(seen).toEqual(rows.map((row) => row.id));
  });

  it("kartta yol tarifi için kesin konum ve adres korunur", () => {
    const card = pageOf(many(1, "Silvan"), 0).items[0]!;
    expect(card).toMatchObject({
      address: "Uzun bir açık adres satırı No: 1",
      latitude: 38.1,
      longitude: 41.1,
      maps_url: "https://maps.example/x",
    });
    expect(hasDirections(card)).toBe(true);
    expect(locationLabel({ ...card, district: null, city: null })).toBe(card.address);
    expect(toPin(make(1, "Silvan"))).toMatchObject({ latitude: 38.1, slug: "Silvan-1" });
  });

  it("hızlı süzgeçler bölge içinde uygulanır", () => {
    const rows = [
      { ...make(1, "Silvan"), has_products: true },
      { ...make(2, "Silvan"), has_products: false },
      { ...make(3, "Ergani"), has_products: true },
    ];
    expect(selectBusinesses(rows, silvan, { siparis: true }).map((row) => row.id)).toEqual([
      "Silvan-1",
    ]);
  });
});

describe("hazır tutulan katalog", () => {
  beforeEach(() => {
    resetCatalogCacheForTests();
    db.requests = 0;
    db.rows = many(317, "Silvan").map((row, index) => ({
      ...row,
      menu_items: index % 2 ? [{ id: "x" }] : [],
    }));
  });

  it("317 işletme tek veritabanı isteğiyle gelir, ürün durumu dahil", async () => {
    const rows = await loadActiveCatalog(0);
    expect(rows).toHaveLength(317);
    expect(db.requests).toBe(1);
    expect(rows[0]!.has_products).toBe(false);
    expect(rows[1]!.has_products).toBe(true);
    expect(rows[1]).not.toHaveProperty("menu_items");
  });

  it("süre dolana kadar yeniden sorulmaz, dolunca tazelenir", async () => {
    await loadActiveCatalog(0);
    await loadActiveCatalog(CATALOG_TTL_MS - 1);
    expect(db.requests).toBe(1);
    db.rows = db.rows.slice(1);
    expect(await loadActiveCatalog(CATALOG_TTL_MS)).toHaveLength(316);
  });

  it("1000'den fazla işletme kesilmez", async () => {
    db.rows = many(2345, "Silvan").map((row) => ({ ...row, menu_items: [] }));
    expect(await loadActiveCatalog(0)).toHaveLength(2345);
  });
});
