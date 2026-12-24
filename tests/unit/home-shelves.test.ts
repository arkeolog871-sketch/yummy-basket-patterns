import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SHELF_LIMIT,
  buildHomeShelves,
  featuredBusinesses,
  rankShelfItems,
} from "@/lib/home-shelves";
import type { RestaurantSummary } from "@/components/restaurant/RestaurantCard";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

function business(overrides: Partial<RestaurantSummary> & { id: string }): RestaurantSummary {
  return {
    slug: overrides.id,
    name: overrides.id,
    tagline: null,
    category: "Restoran",
    sector: "yemek",
    cuisines: [],
    rating: 5,
    review_count: 0,
    delivery_fee: 0,
    delivery_minutes: 30,
    min_order: 0,
    cover_image_url: null,
    ...overrides,
  };
}

// İstanbul 12:00 (UTC 09:00).
const NOON = new Date("2026-12-05T09:00:00Z");
const open = { opens_at: "09:00", closes_at: "22:00" };
const closed = { opens_at: "18:00", closes_at: "23:00" };

describe("ana sayfa rafları", () => {
  it("rafta önce açık olanlar, sonra görseli olanlar; eşitlikte sunucu sırası", () => {
    const ranked = rankShelfItems(
      [
        business({ id: "kapali-gorselli", ...closed, cover_image_url: "x.webp" }),
        business({ id: "acik-gorselsiz-1", ...open }),
        business({ id: "acik-gorselli", ...open, cover_image_url: "y.webp" }),
        business({ id: "acik-gorselsiz-2", ...open }),
        business({ id: "kapali-gorselsiz", ...closed }),
      ],
      NOON,
    );
    expect(ranked.map((item) => item.id)).toEqual([
      "acik-gorselli",
      "acik-gorselsiz-1",
      "acik-gorselsiz-2",
      "kapali-gorselli",
      "kapali-gorselsiz",
    ]);
  });

  it("kategori sırasıyla raf; işletmesi olmayan kategori rafı çıkmıyor", () => {
    const categories = [{ slug: "kafe" }, { slug: "yemek" }, { slug: "taksi" }];
    const shelves = buildHomeShelves(
      [
        business({ id: "y1", sector: "yemek" }),
        business({ id: "k1", sector: "kafe" }),
        business({ id: "y2", sector: "yemek" }),
      ],
      categories,
      NOON,
    );
    expect(shelves.map((shelf) => shelf.category.slug)).toEqual(["kafe", "yemek"]);
    expect(shelves[1]!.total).toBe(2);
  });

  it("rafta en çok 8 işletme, toplam sayı ayrıca tutuluyor (Tümü kartı için)", () => {
    const many = Array.from({ length: 12 }, (_, index) => business({ id: `y${index}` }));
    const [shelf] = buildHomeShelves(many, [{ slug: "yemek" }], NOON);
    expect(SHELF_LIMIT).toBe(8);
    expect(shelf!.items).toHaveLength(8);
    expect(shelf!.total).toBe(12);
  });

  it("öne çıkanlar yalnız kurucunun işaretledikleri, sırası korunarak", () => {
    const list = [
      business({ id: "a", is_featured: true }),
      business({ id: "b" }),
      business({ id: "c", is_featured: true }),
      business({ id: "d", is_featured: false }),
    ];
    expect(featuredBusinesses(list).map((item) => item.id)).toEqual(["a", "c"]);
  });
});

describe("ana sayfa düzeni", () => {
  const page = read("src/routes/index.tsx");

  it("reklam aramanın hemen altında, rafların üstünde (ilk ekranda)", () => {
    const banner = page.indexOf("<HeroBannerSlider banners={bannerSlides} />");
    expect(banner).toBeGreaterThan(page.indexOf('placeholder="Ne arıyorsun?"'));
    expect(banner).toBeLessThan(page.indexOf("<CategoryCircles"));
    expect(banner).toBeLessThan(page.indexOf("<FeaturedStrip"));
    expect(banner).toBeLessThan(page.indexOf("<CategoryShelves"));
    // Reklam tek yerde.
    expect(page.match(/<HeroBannerSlider/g)).toHaveLength(1);
  });

  it("filtre/arama yokken vitrin, biri seçilince sütun seçimli ızgara", () => {
    expect(page).toContain("const browsing = !activeSector && !search.q;");
    expect(page).toContain("{browsing ? null : (");
    expect(page).toContain('aria-label="İşletme görünümü"');
  });

  it("raf ve kategori yuvarlağı kategori filtresini açıyor", () => {
    expect(page).toContain("onSelect={(slug) => apply({ kategori: slug })}");
    expect(page).toContain("onOpenCategory={(slug) => apply({ kategori: slug })}");
  });

  it("'Şu an açık' rafı yok", () => {
    const shelves = read("src/components/home/HomeShelves.tsx");
    expect(shelves).not.toContain("Şu an açık");
  });

  it("öne çıkanlar reklam gibi kendiliğinden kayıyor, sonda başa dönüyor, tutunca duruyor", () => {
    const shelves = read("src/components/home/HomeShelves.tsx");
    expect(shelves).toContain("const FEATURED_AUTOPLAY_MS = 5000;");
    expect(shelves).toMatch(/loop: count > 1/);
    expect(shelves).toContain(
      "window.setInterval(() => advanceCarousel(emblaApi), FEATURED_AUTOPLAY_MS)",
    );
    expect(shelves).toContain("if (paused || holding || count <= 1 || !emblaApi) return;");
    expect(shelves).toContain('window.matchMedia("(prefers-reduced-motion: reduce)").matches');
  });

  it("raf başlığında kategori renginde çizgi", () => {
    const shelves = read("src/components/home/HomeShelves.tsx");
    expect(shelves).toContain("style={color ? { backgroundColor: color } : undefined}");
  });
});

describe("öne çıkarma yalnız kurucuda", () => {
  it("veritabanı: sütun herkese okunur, işletme hesabı yazamaz", () => {
    const file = readdirSync(resolve(__dirname, "../../supabase/migrations")).find((name) =>
      name.endsWith("_featured_businesses.sql"),
    );
    expect(file).toBeTruthy();
    const sql = read(`supabase/migrations/${file}`);
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false");
    expect(sql).toContain(
      "GRANT SELECT (is_featured) ON public.restaurants TO anon, authenticated",
    );
    expect(sql).not.toMatch(/GRANT UPDATE[^;]*is_featured/);
  });

  it("sunucu: bölge yöneticisinin gönderdiği değer yok sayılıyor", () => {
    const fn = read("src/lib/founder.functions.ts");
    expect(fn).toContain(
      "access.isOwner && isFeatured !== undefined ? { is_featured: isFeatured } : {};",
    );
  });

  it("panel: anahtar yalnız sahibe görünüyor; liste sorgusu sütunu okuyor", () => {
    const route = read("src/routes/kurucu.tsx");
    expect(route).toMatch(/\{isOwner \? \([\s\S]{0,200}Öne çıkar/);
    expect(read("src/lib/catalog.functions.ts")).toContain("is_featured");
  });
});
