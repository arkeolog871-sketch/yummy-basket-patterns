/**
 * Kartlarda gösterilen işletme görsellerinin küçük kopyaları.
 *
 * ÖLÇÜLDÜ (canlı, 10 Aralık 2026): ana sayfa ilk açılışta 5,9 MB indiriyordu,
 * 5,2 MB'ı 200–500 KB'lık kapak fotoğraflarıydı; kartta ~360 piksel
 * gösteriliyorlardı. Küçük kopya `<kova>/_thumbs/<genişlik>/<yol>` altında
 * saklanır; `/api/public/media/<kova>/<yol>?w=<genişlik>` varsa onu, yoksa
 * orijinali döner (kısa önbellekle), yani kopya henüz üretilmemişse görsel
 * yine görünür. Kopyaları kurucu paneli tarayıcıda üretir
 * (bkz. thumbnail-backfill.ts).
 */
export const THUMB_WIDTHS = {
  /** Kart kapağı: ~360 piksel × 2x ekran, 16:9. */
  card: 640,
  /** Logo: kartta 36–56 piksel × 3x ekran. */
  logo: 160,
} as const;
export type ThumbKind = keyof typeof THUMB_WIDTHS;

const ALLOWED_WIDTHS = new Set<number>(Object.values(THUMB_WIDTHS));
export const THUMB_PREFIX = "_thumbs";
const MEDIA_PREFIX = "/api/public/media/";

export function isThumbWidth(value: number): boolean {
  return ALLOWED_WIDTHS.has(value);
}

/** İstek adresindeki `w`; izinli bir genişlik değilse null. */
export function parseThumbWidth(raw: string | null): number | null {
  if (!raw || !/^\d{2,4}$/.test(raw)) return null;
  const width = Number(raw);
  return isThumbWidth(width) ? width : null;
}

export function thumbStoragePath(path: string, width: number): string {
  return `${THUMB_PREFIX}/${width}/${path}`;
}

/** "/api/public/media/<kova>/<yol>" → { bucket, path }; başka adres → null. */
export function parseMediaUrl(
  url: string | null | undefined,
): { bucket: string; path: string } | null {
  if (!url || !url.startsWith(MEDIA_PREFIX)) return null;
  const key = url.slice(MEDIA_PREFIX.length).split(/[?#]/)[0] ?? "";
  const slash = key.indexOf("/");
  if (slash <= 0 || slash === key.length - 1) return null;
  return { bucket: key.slice(0, slash), path: key.slice(slash + 1) };
}

/**
 * Kartta gösterilecek adres. Yalnız uygulamanın kendi görsel adresleri
 * küçültülür; dış bağlantı veya boş değer olduğu gibi döner.
 */
export function thumbnailUrl<T extends string | null | undefined>(url: T, kind: ThumbKind): T {
  if (!url || !parseMediaUrl(url)) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}w=${THUMB_WIDTHS[kind]}` as T;
}
