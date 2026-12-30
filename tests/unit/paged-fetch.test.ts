import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chunk, fetchAllPages } from "@/lib/paged-fetch";

const source = (rows: number[]) => async (from: number, to: number) => rows.slice(from, to + 1);

describe("işletme listesi 100 kayıtta kesilmez", () => {
  it("sayfa boyutunu aşan listenin tamamını okur", async () => {
    const all = Array.from({ length: 1234 }, (_, index) => index);
    const rows = await fetchAllPages(source(all), 500, 5000);
    expect(rows).toEqual(all);
  });

  it("tam sayfa boyutunda biten listede fazladan kayıt üretmez", async () => {
    const all = Array.from({ length: 1000 }, (_, index) => index);
    expect(await fetchAllPages(source(all), 500, 5000)).toHaveLength(1000);
  });

  it("üst sınırda durur", async () => {
    const all = Array.from({ length: 9000 }, (_, index) => index);
    expect(await fetchAllPages(source(all), 500, 2000)).toHaveLength(2000);
  });

  it("kimlikleri parçalara böler", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("katalog listesi sabit 100 sınırı kullanmaz", () => {
    const catalog = readFileSync(join(process.cwd(), "src/lib/catalog-list.server.ts"), "utf8");
    expect(catalog).not.toMatch(/\.limit\(100\)/);
    expect(catalog).toContain("fetchAllPages");
  });
});
