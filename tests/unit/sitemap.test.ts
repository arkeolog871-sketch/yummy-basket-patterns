import { describe, expect, it } from "vitest";
import { buildSitemapXml, businessSitemapEntries, staticSitemapEntries } from "@/lib/sitemap";

describe("sitemap", () => {
  it("sabit ve işletme sayfalarını kodlayarak listeler", () => {
    const entries = [
      ...staticSitemapEntries(),
      ...businessSitemapEntries([
        { slug: "kebap-&-pide", updated_at: "2026-12-01T10:00:00Z" },
        { slug: null, updated_at: null },
      ]),
    ];
    const xml = buildSitemapXml(entries);
    expect(xml).toContain("<loc>https://uygulamamcebimde.online/</loc>");
    expect(xml).toContain("<loc>https://uygulamamcebimde.online/kvkk</loc>");
    expect(xml).toContain(
      "<loc>https://uygulamamcebimde.online/restoran/kebap-%26-pide</loc><lastmod>2026-12-01</lastmod>",
    );
    expect(xml).not.toContain("/kurucu");
    expect(xml).not.toContain("/odeme");
    expect(xml.match(/<loc>https:\/\/uygulamamcebimde\.online\/<\/loc>/g)).toHaveLength(1);
  });
});

describe("indirme adresi", () => {
  it("site haritası APK sayfasını değil mağaza bağlantıları sayfasını verir", () => {
    const paths = staticSitemapEntries().map((entry) => entry.path);
    expect(paths).toContain("/uygulama");
    expect(paths).not.toContain("/indir");
  });
});
