import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { orderContactStatus } from "@/lib/overview-row-status";

const read = (path: string) => readFileSync(path, "utf8");

describe("ayrıntı listesinde satır rengi yazıdan gelir", () => {
  it("aynı cümle her durumda aynı rengi taşır", () => {
    expect(orderContactStatus(true, true).tone).toBe("ok");
    expect(orderContactStatus(true, false).tone).toBe("ok");
    expect(orderContactStatus(false, true).tone).toBe("warn");
    expect(orderContactStatus(false, false).tone).toBeNull();
  });

  it("farklı cümleler farklı renkler alır", () => {
    const statuses = [
      orderContactStatus(true, true),
      orderContactStatus(false, true),
      orderContactStatus(false, false),
    ];

    expect(statuses.map((status) => status.meta)).toEqual([
      "WhatsApp'tan sipariş alır",
      "cep numarası yok",
      "telefon yok",
    ]);
    expect(new Set(statuses.map((status) => status.tone)).size).toBe(3);
  });

  it("renk, cümlenin söylemediği vitrin bilgisine bakmaz", () => {
    const source = read("src/lib/founder-overview-detail.functions.ts");

    expect(source).toContain("orderContactStatus(");
    expect(source).not.toContain("tone: canNotify && products > 0");
  });
});
