import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { base64ToBytes, bytesToBase64, documentContentType } from "@/lib/business-document-file";

const migration = readFileSync(
  "drizzle/migrations/0017_founder_second_step_policies_and_application_cover.sql",
  "utf8",
);

describe("yönetici verisi ikinci adım olmadan açılmaz", () => {
  it("sipariş, reklam ve hata kaydı kuralları ikinci adımı şart koşar", () => {
    for (const policy of [
      "orders_founder_select",
      "advertisements_founder_all",
      '"Founders can view app errors"',
      '"Founders can update app errors"',
      '"Founders can delete app errors"',
    ]) {
      const at = migration.indexOf(`ALTER POLICY ${policy} `);
      expect(at, policy).toBeGreaterThan(-1);
      const statement = migration.slice(at, migration.indexOf(";", at));
      expect(statement, policy).toMatch(/has_role\(auth\.uid\(\), 'founder'/);
      expect(statement, policy).toMatch(/founder_second_step_ok\(\)/);
    }
    expect(migration).toMatch(/founder_second_step_ok\(\) FROM PUBLIC, anon/);
  });

  it("onaylanmamış başvurunun görseli herkese açık sunulmaz", () => {
    const fn = migration.slice(migration.indexOf("FUNCTION public.media_object_servable"));
    expect(fn).not.toMatch(/business_applications/);
  });
});

describe("işletme belgesi", () => {
  it("paylaşılabilir bağlantı üretilmez, her açılışta yönetici yetkisi denetlenir", () => {
    const source = readFileSync("src/lib/compliance-review.functions.ts", "utf8");
    expect(source).not.toMatch(/createSignedUrl/);
    const body = source.slice(source.indexOf("export const openBusinessDocument"));
    expect(body.indexOf("founderGuard(")).toBeGreaterThan(-1);
    expect(body.indexOf("founderGuard(")).toBeLessThan(body.indexOf(".download("));
  });

  it("yalnız PDF ve fotoğraf türüyle açılır", () => {
    expect(documentContentType("a/b.pdf", "text/html")).toBe("application/pdf");
    expect(documentContentType("a/b.html", "text/html")).toBe("application/octet-stream");
    expect(documentContentType("a/b.bin", "image/png")).toBe("image/png");
  });

  it("içerik bozulmadan taşınır", () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });
});
