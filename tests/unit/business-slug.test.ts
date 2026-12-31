import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isSlugTaken, slugCandidates } from "@/lib/business-slug";

describe("aynı adlı işletmenin sayfa adresi", () => {
  it("önce ad, sonra ilçeli, sonra numaralı adres denenir", () => {
    expect(slugCandidates("taksi", "Çermik").slice(0, 4)).toEqual([
      "taksi",
      "taksi-cermik",
      "taksi-cermik-2",
      "taksi-cermik-3",
    ]);
  });

  it("ilçe zaten varsa tekrarlanmaz, ilçe yoksa numaraya geçilir", () => {
    expect(slugCandidates("taksi-cermik", "Çermik")[1]).toBe("taksi-cermik-2");
    expect(slugCandidates("taksi", null)[1]).toBe("taksi-2");
  });

  it("uzun adda sınır aşılmaz, bütün adresler geçerli ve farklıdır", () => {
    const list = slugCandidates("a".repeat(60), "Yenişehir");
    expect(new Set(list).size).toBe(list.length);
    for (const slug of list) expect(slug).toMatch(/^[a-z0-9-]{2,60}$/);
  });

  it("yalnız adres çakışması yeniden denenir; onay bunu kullanır", () => {
    const message = 'duplicate key value violates unique constraint "restaurants_slug_key"';
    expect(isSlugTaken({ code: "23505", message })).toBe(true);
    expect(isSlugTaken({ code: "23505", message: "restaurants_pkey" })).toBe(false);
    expect(isSlugTaken(null)).toBe(false);
    const source = readFileSync("src/lib/business-applications.functions.ts", "utf8");
    expect(source).toContain("slugCandidates(application.slug, application.district)");
  });
});
