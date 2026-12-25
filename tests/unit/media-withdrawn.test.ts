import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("kaldırılan görseller", () => {
  const route = readFileSync("src/routes/api/public/media.$.ts", "utf8");

  it("kullanım denetimi geçmeden hiçbir dosya indirilmez", () => {
    const check = route.indexOf('rpc("media_object_servable"');
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(route.indexOf("storage.download("));
    // Denetim hata verirse de dosya sunulmaz (kapalı başarısız).
    expect(route).toMatch(/if \(servable\.error \|\| servable\.data !== true\) \{/);
  });
});

describe("yayından kaldırılan işletmenin görselleri", () => {
  const migration = readFileSync(
    "drizzle/migrations/0020_media_requires_published_business.sql",
    "utf8",
  );

  it("kapak, logo, galeri ve ürün görseli yalnız işletme yayındayken sunulur", () => {
    const body = migration.slice(migration.indexOf("SELECT\n"), migration.indexOf("$$;"));
    for (const table of ["public.restaurants r, target", "public.business_media m", "public.menu_items i"]) {
      const at = body.indexOf(table);
      expect(at, table).toBeGreaterThan(-1);
      expect(body.slice(at, body.indexOf(")", body.indexOf("WHERE", at))), table).toMatch(
        /WHERE r\.is_active AND/,
      );
    }
    expect(migration).toMatch(/FROM PUBLIC, anon/);
  });
});
