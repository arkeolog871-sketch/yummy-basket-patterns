import { describe, expect, it } from "vitest";
import { businessCoverSource, businessInitials } from "@/lib/business-visual";

describe("otomatik işletme görseli", () => {
  it("kapak eklenmemiş mevcut ve yeni işletmelerde standart kapağı seçer", () => {
    expect(businessCoverSource(null)).toBeNull();
    expect(businessCoverSource(undefined)).toBeNull();
    expect(businessCoverSource("  ")).toBeNull();
  });
  it("işletmenin yüklediği görseli standart kapak yerine seçer", () => {
    expect(businessCoverSource("https://example.com/business.webp")).toBe("https://example.com/business.webp");
  });
  it("logosuz işletmenin ambleminde Türkçe baş harfleri kullanır", () => {
    expect(businessInitials("  ışık iletişim  ")).toBe("Iİ");
    expect(businessInitials("İpek Giyim Mağazası")).toBe("İG");
  });
});