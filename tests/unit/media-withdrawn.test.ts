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
