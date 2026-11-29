import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as webp from "@jsquash/webp/decode";
import { businessShareCardUrl, SHARE_CARD_SIZE } from "@/lib/share";
import { formatPhoneForCard } from "@/lib/share-card/format";
import { sniffImage, toDataUri } from "@/lib/share-card/images";
import { renderShareCardJpeg } from "@/lib/share-card/render";
import type { ShareCardData } from "@/lib/share-card/card";

const root = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const bytes = (path: string) => readFileSync(resolve(root, path));

/**
 * Kullanıcı isteği: paylaşılan bağlantının önizlemesinde kapak fotoğrafı
 * değil sayfanın görünümü olsun (menü ve iletişim dahil) ve kart dikey olup
 * ekranın büyük kısmını kaplasın. Kart sunucuda (Cloudflare Workers) çiziliyor.
 */
describe("paylaşım kartı adresi", () => {
  it("üretim alan adında, işletme güncellenince değişen sürüm parametresiyle", () => {
    const a = businessShareCardUrl(
      { slug: "kahve-diyari", updated_at: "2026-11-01T10:00:00Z" },
      289,
    );
    const b = businessShareCardUrl(
      { slug: "kahve-diyari", updated_at: "2026-11-02T10:00:00Z" },
      289,
    );
    const c = businessShareCardUrl(
      { slug: "kahve-diyari", updated_at: "2026-11-02T10:00:00Z" },
      290,
    );
    expect(a).toMatch(
      /^https:\/\/uygulamamcebimde\.online\/api\/public\/share-card\/kahve-diyari\?v=/,
    );
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
  });

  it("kart dikey ve WhatsApp'ın büyük önizleme şartlarına uygun (genişlik ≥ 300)", () => {
    expect(SHARE_CARD_SIZE.width).toBeGreaterThanOrEqual(300);
    expect(SHARE_CARD_SIZE.height).toBeGreaterThan(SHARE_CARD_SIZE.width);
  });
});

describe("paylaşım kartı yardımcıları", () => {
  it("telefon okunur biçime getiriliyor", () => {
    expect(formatPhoneForCard("05413341694")).toBe("0541 334 16 94");
    expect(formatPhoneForCard("+90 541 334 16 94")).toBe("0541 334 16 94");
    expect(formatPhoneForCard("444 1 234")).toBe("444 1 234");
    expect(formatPhoneForCard("  ")).toBeNull();
  });

  it("görsel türü içerikten anlaşılıyor (uzantıya güvenilmiyor)", () => {
    expect(sniffImage(bytes("public/app-icon-192.png"))).toBe("png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(
      "jpeg",
    );
    expect(sniffImage(new TextEncoder().encode("RIFF....WEBPVP8 "))).toBe("webp");
    expect(sniffImage(new TextEncoder().encode("<svg xmlns=..."))).toBeNull();
  });
});

describe("paylaşım kartı çizimi", () => {
  it("WebP ürün görseli çözülüp JPEG'e çevriliyor ve kart 600 KB altı bir JPEG", async () => {
    await webp.init(
      await WebAssembly.compile(bytes("node_modules/@jsquash/webp/codec/dec/webp_dec.wasm")),
    );
    // 1×1 kayıpsız WebP.
    const tinyWebp = Uint8Array.from(
      atob("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="),
      (c) => c.charCodeAt(0),
    );
    const webpUri = await toDataUri(tinyWebp, (b) => webp.default(b) as never);
    expect(webpUri).toMatch(/^data:image\/jpeg;base64,/);

    const font = (name: string, weight: 400 | 600 | 700 | 800, subset: string) => ({
      name,
      weight,
      style: "normal" as const,
      data: bytes(
        `node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-${subset}-${weight}-normal.woff`,
      ),
    });
    const fonts = ([400, 600, 700, 800] as const).flatMap((w) => [
      font("Jakarta", w, "latin"),
      font("JakartaExt", w, "latin-ext"),
    ]);
    const data: ShareCardData = {
      name: "SİMPİL YAYLIM HİNCİLİK",
      category: "Çiftlik",
      tagline: "Hindi besi çiftliği. Canlı hindi Satışı",
      phone: "0541 334 16 94",
      location: "Silvan",
      rating: 0,
      reviewCount: 0,
      hours: null,
      delivery: "Ücretsiz teslimat",
      onsiteOnly: false,
      cover: null,
      logo: null,
      appLogo: `data:image/png;base64,${bytes("public/app-icon-192.png").toString("base64")}`,
      items: [
        { name: "Dişi hindi", priceLabel: "₺2.000", image: webpUri },
        { name: "Erkek hindi", priceLabel: "₺3.000", image: null },
      ],
      itemCount: 2,
      host: "uygulamamcebimde.online",
    };
    const jpeg = await renderShareCardJpeg(
      {
        layoutWasm: bytes("node_modules/satori/yoga.wasm"),
        resvgWasm: bytes("node_modules/@resvg/resvg-wasm/index_bg.wasm"),
        fonts,
      },
      data,
    );
    expect([jpeg[0], jpeg[1], jpeg[2]]).toEqual([0xff, 0xd8, 0xff]);
    expect(jpeg.length).toBeLessThan(600 * 1024);
  }, 30_000);
});

describe("Cloudflare Workers uyumluluğu", () => {
  const assets = read("src/lib/share-card/assets.server.ts");

  it("WebAssembly dosyaları modül olarak içe aktarılıyor (Workers bayttan derlemeye izin vermez)", () => {
    expect(assets).toContain('from "satori/yoga.wasm?module"');
    expect(assets).toContain('from "@resvg/resvg-wasm/index_bg.wasm?module"');
    expect(assets).toContain('from "@jsquash/webp/codec/dec/webp_dec.wasm?module"');
    expect(read("vite.config.ts")).toContain("wasmModuleExternalPlugin()");
  });

  it("satori, yüklenirken gömülü wasm derleyen sürüme (0.6x, HarfBuzz) yükseltilmemiş", () => {
    // YAŞANDI: satori 0.63 gömülü HarfBuzz'ı yüklenir yüklenmez derliyor;
    // Workers "Wasm code generation disallowed by embedder" ile reddediyor.
    const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
    expect(pkg.dependencies["satori"]).toBe("0.26.0");
    expect(read("node_modules/satori/dist/standalone.js")).not.toContain("HarfBuzz");
  });

  it("çizim başarısız olursa kapak görseline yönlendiriliyor, önizleme görselsiz kalmıyor", () => {
    const route = read("src/routes/api/public/share-card.$slug.ts");
    expect(route).toContain("status: 302");
    expect(route).toContain("withWorkerLocation(");
  });
});
