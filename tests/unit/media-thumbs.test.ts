import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  parseMediaUrl,
  parseThumbWidth,
  thumbStoragePath,
  thumbnailUrl,
  THUMB_WIDTHS,
} from "@/lib/media-thumbs";

const read = (path: string) => readFileSync(path, "utf8");
const cover = "/api/public/media/business-images/0b1c2d3e-1111-4222-8333-444455556666/abc.jpg";

describe("kart görsellerinin küçük kopyası", () => {
  it("yalnız uygulamanın görsel adreslerine genişlik ekler", () => {
    expect(thumbnailUrl(cover, "card")).toBe(`${cover}?w=${THUMB_WIDTHS.card}`);
    expect(thumbnailUrl(`${cover}?v=2`, "logo")).toBe(`${cover}?v=2&w=${THUMB_WIDTHS.logo}`);
    expect(thumbnailUrl("https://example.com/a.jpg", "card")).toBe("https://example.com/a.jpg");
    expect(thumbnailUrl(null, "card")).toBeNull();
    expect(thumbnailUrl("", "logo")).toBe("");
  });

  it("yalnız izinli genişlikleri kabul eder", () => {
    expect(parseThumbWidth(String(THUMB_WIDTHS.card))).toBe(THUMB_WIDTHS.card);
    expect(parseThumbWidth(String(THUMB_WIDTHS.logo))).toBe(THUMB_WIDTHS.logo);
    expect(parseThumbWidth("641")).toBeNull();
    expect(parseThumbWidth("../x")).toBeNull();
    expect(parseThumbWidth(null)).toBeNull();
  });

  it("kopya yolunu orijinalden türetir, adresi ayrıştırır", () => {
    expect(thumbStoragePath("r/a.jpg", 640)).toBe("_thumbs/640/r/a.jpg");
    expect(parseMediaUrl(`${cover}?w=640`)).toEqual({
      bucket: "business-images",
      path: "0b1c2d3e-1111-4222-8333-444455556666/abc.jpg",
    });
    expect(parseMediaUrl("/api/public/media/")).toBeNull();
    expect(parseMediaUrl("https://x/api/public/media/a/b")).toBeNull();
  });

  it("görsel sunucusu kopya yoksa orijinali kısa önbellekle döner", () => {
    const route = read("src/routes/api/public/media.$.ts");
    expect(route).toContain('parseThumbWidth(new URL(request.url).searchParams.get("w"))');
    expect(route).toContain('thumbMissing ? "public, max-age=600" : IMMUTABLE');
    // Yol doğrulaması kopya aramasından önce yapılır.
    expect(route.indexOf("SAFE_MEDIA_PATH.test(path)")).toBeLessThan(
      route.indexOf("thumbStoragePath(path, width)"),
    );
  });

  it("kopya yazma ve listeleme yalnız kurucuya açık; silmede kopyalar da gider", () => {
    const fn = read("src/lib/media-maintenance.functions.ts");
    const save = fn.slice(fn.indexOf("export const saveMediaThumbnail"));
    expect(save).toContain("assertFounder(");
    expect(save).toContain("SAFE_MEDIA_PATH.test(data.path)");
    expect(save).toContain("thumbStoragePath(data.path, data.width)");
    const list = fn.slice(fn.indexOf("export const listMissingThumbnails"));
    expect(list).toContain("assertFounder(");
    const remove = read("src/lib/vendor-media.server.ts");
    expect(remove).toContain("remove([path, ...thumbs])");
  });

  it("kartlar küçük kopyayı kullanır", () => {
    expect(read("src/components/home/HomeShelves.tsx")).toContain(
      'thumbnailUrl(business.cover_image_url, "card")',
    );
    expect(read("src/components/restaurant/RestaurantCard.tsx")).toContain(
      'thumbnailUrl(restaurant.cover_image_url, "card")',
    );
  });
});
