import { describe, expect, it } from "vitest";
import { maskIpAddress } from "@/lib/trusted-ip";
import { isAllowedShareImageUrl, safeShareFallbackImage } from "@/lib/share";
import { isPublishedBrandPath } from "@/lib/upload-limits";

describe("maskIpAddress", () => {
  it("IPv4 son kısmını sıfırlar", () => {
    expect(maskIpAddress("88.230.12.45")).toBe("88.230.12.0");
  });
  it("IPv6'nın ilk üç bloğunu tutar", () => {
    expect(maskIpAddress("2a02:4e0:2d18:abcd::1")).toBe("2a02:4e0:2d18::");
  });
  it("boş veya bozuk değerde null döner", () => {
    expect(maskIpAddress(null)).toBeNull();
    expect(maskIpAddress("")).toBeNull();
    expect(maskIpAddress("not-an-ip")).toBeNull();
  });
});

describe("paylaşım kartı görsel adresleri", () => {
  it("yalnız izinli https sunucularına izin verir", () => {
    expect(isAllowedShareImageUrl("https://cdn.myikas.com/a.jpg")).toBe(true);
    expect(isAllowedShareImageUrl("https://abc.supabase.co/storage/v1/x.png")).toBe(true);
    expect(isAllowedShareImageUrl("https://uygulamamcebimde.online/app-icon-512.png")).toBe(true);
    expect(isAllowedShareImageUrl("http://cdn.myikas.com/a.jpg")).toBe(false);
    expect(isAllowedShareImageUrl("https://evil.example/a.jpg")).toBe(false);
    expect(isAllowedShareImageUrl("https://cdn.myikas.com.evil.example/a.jpg")).toBe(false);
    expect(isAllowedShareImageUrl("https://user@cdn.myikas.com/a.jpg")).toBe(false);
    expect(isAllowedShareImageUrl("https://cdn.myikas.com:8443/a.jpg")).toBe(false);
    expect(isAllowedShareImageUrl("https://169.254.169.254/latest")).toBe(false);
  });
  it("izinsiz yönlendirmede uygulama simgesine düşer", () => {
    expect(safeShareFallbackImage("https://evil.example/x.jpg")).toBe(
      "https://uygulamamcebimde.online/app-icon-512.png",
    );
    expect(safeShareFallbackImage(null)).toBe("https://uygulamamcebimde.online/app-icon-512.png");
    expect(
      safeShareFallbackImage("https://uygulamamcebimde.online/api/public/media/a/b.webp"),
    ).toBe("https://uygulamamcebimde.online/api/public/media/a/b.webp");
  });
});

describe("isPublishedBrandPath", () => {
  const settings = {
    logo_url: "/logo-mark.png",
    favicon_url: null,
    banner_url: "/api/public/brand/banner/abc-123.png",
  };
  it("sitede kullanılan dosyayı verir", () => {
    expect(isPublishedBrandPath("banner/abc-123.png", settings)).toBe(true);
  });
  it("kullanılmayan veya eski dosyayı vermez", () => {
    expect(isPublishedBrandPath("banner/old-999.png", settings)).toBe(false);
    expect(isPublishedBrandPath("ads/abc-123.png", settings)).toBe(false);
    expect(isPublishedBrandPath("banner/abc-123.png", null)).toBe(false);
  });
});
