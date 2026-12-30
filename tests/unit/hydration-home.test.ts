import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * ÖLÇÜLDÜ (canlı hata kaydı, 23 Eylül 2026): ana sayfada React #418
 * (hidrasyon uyuşmazlığı), 281 kez. Geliştirme modunda React farkı gösterdi:
 * sunucu `index.tsx`'teki "N işletme listeleniyor" satırını basmış, istemci
 * basmamış. Sebep: yükleyici listeyi sunucunun sorgu önbelleğine koyuyordu ama
 * sorgu önbelleği istemciye taşınmıyor; istemci hidrasyonda listeyi
 * "yükleniyor" sanıyordu. Artık sunucu listeyi hiç basmaz.
 */
describe("ana sayfa hidrasyonu", () => {
  const page = readFileSync("src/routes/index.tsx", "utf8");

  it("liste yalnız tarayıcıda ve bölge belli olunca istenir; ilk çizim iki tarafta aynıdır", () => {
    expect(page).not.toContain("loader:");
    expect(page).not.toContain("useSuspenseQuery");
    expect(page).toContain("enabled: browsing && regionState.ready,");
    expect(page).toContain("enabled: !browsing && regionState.ready,");
    expect(page).toContain("const loadingFirst = current.isPending || !regionState.ready;");
  });
});
