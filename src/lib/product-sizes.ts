/**
 * Ürün bedenleri ve beden başına stok (sahibin kararı, 18 Aralık 2026).
 *
 * `menu_items.sizes` = [{ label, stock }]; NULL bedensiz ürün demektir.
 * Bedenli üründe toplam stok bedenlerin toplamıdır (veritabanı tetikleyicisi
 * `menu_items_normalize_sizes` bunu zorlar). Stok sayısı vitrine gitmez:
 * müşteri yalnız bedenin satışta olup olmadığını görür.
 */

export type ProductSize = { label: string; stock: number };
/** Vitrindeki beden: sayı yok, yalnız satılabilir mi bilgisi. */
export type PublicProductSize = { label: string; in_stock: boolean };

export const MAX_SIZES = 30;
export const MAX_SIZE_LABEL = 20;

export const SIZE_PRESETS: ReadonlyArray<{ id: string; name: string; labels: string[] }> = [
  { id: "harf", name: "Harfli (S-M-L)", labels: ["XS", "S", "M", "L", "XL", "2XL", "3XL"] },
  {
    id: "numara",
    name: "Numaralı giyim (34-52)",
    labels: ["34", "36", "38", "40", "42", "44", "46", "48", "50", "52"],
  },
  {
    id: "ayakkabi",
    name: "Ayakkabı (35-46)",
    labels: ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"],
  },
  {
    id: "cocuk",
    name: "Çocuk (yaş)",
    labels: [
      "0-3 ay",
      "3-6 ay",
      "6-12 ay",
      "1-2 yaş",
      "3-4 yaş",
      "5-6 yaş",
      "7-8 yaş",
      "9-10 yaş",
      "11-12 yaş",
    ],
  },
  { id: "tek", name: "Standart (tek beden)", labels: ["Standart"] },
];

/** Beden seçeneği ürün formunda kendiliğinden açık gelen işletme sektörü. */
export function sectorUsesSizes(sector: string | null | undefined): boolean {
  return sector === "giyim";
}

export function cleanSizeLabel(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_SIZE_LABEL);
}

/** Veritabanından gelen değeri güvenle okur; geçersiz ya da boşsa null. */
export function parseSizes(value: unknown): ProductSize[] | null {
  if (!Array.isArray(value)) return null;
  const out: ProductSize[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const label = typeof row["label"] === "string" ? cleanSizeLabel(row["label"]) : "";
    const stock = Number(row["stock"]);
    if (!label || seen.has(label) || !Number.isFinite(stock)) continue;
    seen.add(label);
    out.push({ label, stock: Math.max(0, Math.floor(stock)) });
  }
  return out.length > 0 ? out : null;
}

export function totalSizeStock(sizes: ReadonlyArray<ProductSize>): number {
  return sizes.reduce((sum, size) => sum + size.stock, 0);
}

export function toPublicSizes(
  sizes: ReadonlyArray<ProductSize> | null,
): PublicProductSize[] | null {
  if (!sizes || sizes.length === 0) return null;
  return sizes.map((size) => ({ label: size.label, in_stock: size.stock > 0 }));
}

/**
 * İşletme formu kaydedilirken: form açıkken gelen siparişlerin düştüğü stok
 * geri gelmesin diye mutlak sayı değil fark uygulanır. Formda görülen eski
 * değer (`previous`) ile yeni değer arasındaki fark, veritabanındaki güncel
 * değere eklenir. Yeni eklenen beden formdaki sayıyla başlar.
 */
export function mergeSizeStocks(
  current: ReadonlyArray<ProductSize> | null,
  previous: ReadonlyArray<ProductSize> | null,
  next: ReadonlyArray<ProductSize>,
): ProductSize[] {
  const currentBy = new Map((current ?? []).map((size) => [size.label, size.stock]));
  const previousBy = new Map((previous ?? []).map((size) => [size.label, size.stock]));
  return next.map((size) => {
    const seen = previousBy.get(size.label);
    const live = currentBy.get(size.label);
    if (seen == null || live == null) return { label: size.label, stock: size.stock };
    return { label: size.label, stock: Math.max(0, live + (size.stock - seen)) };
  });
}

/** Sepette aynı ürünün farklı bedenleri ayrı satırdır. */
export function cartLineKey(menuItemId: string, size?: string | null): string {
  return size ? `${menuItemId}|${size}` : menuItemId;
}

/** Sipariş ve mesajlarda görünen ad: "Elbise (M)". Sipariş RPC'siyle aynı biçim. */
export function nameWithSize(name: string, size?: string | null): string {
  return size ? `${name} (${size})` : name;
}
