import { describe, expect, it } from "vitest";
import {
  cartLineKey,
  mergeSizeStocks,
  nameWithSize,
  parseSizes,
  sectorUsesSizes,
  toPublicSizes,
  totalSizeStock,
} from "@/lib/product-sizes";
import { createOrderSchema } from "@/lib/order-placement";

describe("ürün bedenleri", () => {
  it("biten beden müşteriye tükendi olarak gider, stok sayısı gitmez", () => {
    const sizes = parseSizes([
      { label: "S", stock: 2 },
      { label: "M", stock: 0 },
    ]);
    expect(toPublicSizes(sizes)).toEqual([
      { label: "S", in_stock: true },
      { label: "M", in_stock: false },
    ]);
  });

  it("toplam stok bedenlerin toplamıdır", () => {
    expect(
      totalSizeStock([
        { label: "S", stock: 2 },
        { label: "M", stock: 0 },
        { label: "L", stock: 5 },
      ]),
    ).toBe(7);
  });

  it("bedeni olmayan ürün bedensiz sayılır", () => {
    expect(parseSizes(null)).toBeNull();
    expect(parseSizes([])).toBeNull();
    expect(toPublicSizes(null)).toBeNull();
  });

  it("aynı ürünün farklı bedenleri sepette ayrı satırdır", () => {
    expect(cartLineKey("a", "M")).not.toBe(cartLineKey("a", "L"));
    expect(cartLineKey("a", null)).toBe("a");
  });

  it("sipariş mesajında beden ürün adının yanında yazar", () => {
    expect(nameWithSize("Elbise", "M")).toBe("Elbise (M)");
    expect(nameWithSize("Elbise", null)).toBe("Elbise");
  });

  it("form açıkken satılan beden stoğu kayıtla geri gelmez", () => {
    // Form açıldığında S=5 görüldü, bu arada 2 adet satıldı (güncel 3),
    // işletme S'yi 5'ten 6'ya çıkardı: sonuç 4 olmalı, 6 değil.
    const merged = mergeSizeStocks(
      [{ label: "S", stock: 3 }],
      [{ label: "S", stock: 5 }],
      [
        { label: "S", stock: 6 },
        { label: "XL", stock: 4 },
      ],
    );
    expect(merged).toEqual([
      { label: "S", stock: 4 },
      { label: "XL", stock: 4 },
    ]);
  });

  it("beden alanı giyim işletmelerinde açık gelir", () => {
    expect(sectorUsesSizes("giyim")).toBe(true);
    expect(sectorUsesSizes("yemek")).toBe(false);
  });

  it("sipariş isteği seçilen bedeni taşır", () => {
    const parsed = createOrderSchema.parse({
      restaurant_id: "11111111-1111-4111-8111-111111111111",
      items: [{ menu_item_id: "22222222-2222-4222-8222-222222222222", quantity: 1, size: "M" }],
      recipient_name: "Ad Soyad",
      phone: "05000000000",
      city: "Diyarbakır",
      district: "Silvan",
      street: "Sokak 1",
    });
    expect(parsed.items[0]?.size).toBe("M");
  });
});
