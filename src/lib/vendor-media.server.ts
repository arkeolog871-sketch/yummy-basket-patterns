import { randomUUID } from "crypto";

/** `/api/public/media/$` proxy'sinin ve founder "görselleri küçült"
 * aracının izin verdiği kovalar/yol biçimi — tek yerden yönetilsin diye. */
export const ALLOWED_MEDIA_BUCKETS = new Set(["product-images", "business-images", "banners"]);
const MEDIA_UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
export const SAFE_MEDIA_PATH = new RegExp(
  `^(?:${MEDIA_UUID}/[A-Za-z0-9-]+\\.(?:png|jpg|webp|avif)|ads/${MEDIA_UUID}\\.(?:png|jpg|jpeg|webp|gif|avif|bmp|heic|heif|mp4|mov|webm))$`,
  "i",
);

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export type SniffedImage = {
  contentType: string;
  extension: string;
};

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export function decodeValidatedImage(
  base64: string,
  contentType: string,
  maxBytes = MAX_IMAGE_BYTES,
): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new Error("Görsel verisi geçersiz.");
  }

  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    throw new Error("Görsel verisi geçersiz.");
  }
  if (binary.length === 0 || binary.length > maxBytes) {
    throw new Error("Görsel boyutu izin verilen sınırı aşıyor.");
  }

  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  assertImageMagic(bytes, contentType);
  return bytes;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes.slice(0, 8).every((byte, i) => byte === [137, 80, 78, 71, 13, 10, 26, 10][i])
  );
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isWebp(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP";
}

function isGif(bytes: Uint8Array): boolean {
  if (bytes.length < 6) return false;
  const header = ascii(bytes, 0, 6);
  return header === "GIF87a" || header === "GIF89a";
}

function isBmp(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d;
}

function isIco(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0 &&
    bytes[1] === 0 &&
    (bytes[2] === 1 || bytes[2] === 2) &&
    bytes[3] === 0
  );
}

function ftypBrand(bytes: Uint8Array): string {
  if (bytes.length < 12 || ascii(bytes, 4, 4) !== "ftyp") return "";
  return ascii(bytes, 8, 4).toLowerCase();
}

function isAvif(bytes: Uint8Array): boolean {
  return ["avif", "avis"].includes(ftypBrand(bytes));
}

function isHeif(bytes: Uint8Array): boolean {
  return ["heic", "heix", "heif", "heis", "mif1", "msf1"].includes(ftypBrand(bytes));
}

const IMAGE_FTYP = new Set(["avif", "avis", "heic", "heix", "heif", "heis", "mif1", "msf1"]);

function isWebm(bytes: Uint8Array): boolean {
  if (
    bytes.length < 4 ||
    bytes[0] !== 0x1a ||
    bytes[1] !== 0x45 ||
    bytes[2] !== 0xdf ||
    bytes[3] !== 0xa3
  ) {
    return false;
  }
  const head = ascii(bytes, 0, Math.min(bytes.length, 80)).toLowerCase();
  if (head.includes("matroska") && !head.includes("webm")) return false;
  return true;
}

function sniffVideo(bytes: Uint8Array): SniffedImage | null {
  if (isWebm(bytes)) return { contentType: "video/webm", extension: "webm" };
  const brand = ftypBrand(bytes);
  if (!brand || IMAGE_FTYP.has(brand)) return null;
  if (brand === "qt  ") return { contentType: "video/quicktime", extension: "mov" };
  return { contentType: "video/mp4", extension: "mp4" };
}

function sniffRasterImage(bytes: Uint8Array): SniffedImage | null {
  if (isPng(bytes)) return { contentType: "image/png", extension: "png" };
  if (isJpeg(bytes)) return { contentType: "image/jpeg", extension: "jpg" };
  if (isWebp(bytes)) return { contentType: "image/webp", extension: "webp" };
  if (isGif(bytes)) return { contentType: "image/gif", extension: "gif" };
  if (isAvif(bytes)) return { contentType: "image/avif", extension: "avif" };
  if (isBmp(bytes)) return { contentType: "image/bmp", extension: "bmp" };
  if (isIco(bytes)) return { contentType: "image/x-icon", extension: "ico" };
  return null;
}

function sanitizeSvgBytes(bytes: Uint8Array, maxBytes: number): Uint8Array {
  let text: string;
  try {
    text = new TextDecoder().decode(bytes);
  } catch {
    throw new Error("SVG verisi geçersiz.");
  }
  if (
    text.length === 0 ||
    text.length > maxBytes ||
    !/<svg[\s>]/i.test(text) ||
    /<script[\s>]|on[a-z]+\s*=|javascript:|data:text\/html|<foreignObject/i.test(text)
  ) {
    throw new Error("Güvenli olmayan SVG reddedildi.");
  }
  return Uint8Array.from(new TextEncoder().encode(text));
}

function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8", { fatal: false }).decode(
    bytes.slice(0, Math.min(bytes.length, 512)),
  );
  return /<svg[\s>]/i.test(head) || /<\?xml[\s\S]{0,200}<svg[\s>]/i.test(head);
}

/** Detects images plus MP4 / MOV / WEBM from file bytes. Stores HTML5 MIME types. */
export function prepareAdMediaBytes(
  bytes: Uint8Array,
  maxBytes: number,
): { bytes: Uint8Array; contentType: string; extension: string } {
  if (bytes.length === 0 || bytes.length > maxBytes) {
    throw new Error("Dosya boyutu izin verilen sınırı aşıyor.");
  }
  if (isHeif(bytes)) {
    throw new Error(
      "HEIC/HEIF tarayıcıda açılamaz. PNG, JPEG, WebP, GIF, AVIF, MP4, MOV veya WEBM kullanın.",
    );
  }
  const raster = sniffRasterImage(bytes);
  if (raster) return { bytes, contentType: raster.contentType, extension: raster.extension };
  const video = sniffVideo(bytes);
  if (video) return { bytes, contentType: video.contentType, extension: video.extension };
  if (looksLikeSvg(bytes)) {
    return {
      bytes: sanitizeSvgBytes(bytes, maxBytes),
      contentType: "image/svg+xml",
      extension: "svg",
    };
  }
  throw new Error("Desteklenmeyen dosya formatı");
}

export function prepareAdImageBytes(
  bytes: Uint8Array,
  maxBytes: number,
): { bytes: Uint8Array; contentType: string; extension: string } {
  return prepareAdMediaBytes(bytes, maxBytes);
}

function assertImageMagic(bytes: Uint8Array, contentType: string): void {
  const valid =
    (contentType === "image/png" && isPng(bytes)) ||
    ((contentType === "image/jpeg" || contentType === "image/jpg") && isJpeg(bytes)) ||
    (contentType === "image/webp" && isWebp(bytes)) ||
    (contentType === "image/gif" && isGif(bytes)) ||
    (contentType === "image/avif" && isAvif(bytes)) ||
    (contentType === "image/bmp" && isBmp(bytes)) ||
    ((contentType === "image/x-icon" || contentType === "image/vnd.microsoft.icon") &&
      isIco(bytes));
  if (!valid) throw new Error("Görsel içeriği türüyle eşleşmiyor.");
}

export function decodeValidatedBrandImage(base64: string, contentType: string): Uint8Array {
  if (contentType !== "image/svg+xml") {
    return decodeValidatedImage(base64, contentType, 2 * 1024 * 1024);
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 === 1) {
    throw new Error("Görsel verisi geçersiz.");
  }

  let text: string;
  try {
    text = new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
  } catch {
    throw new Error("SVG verisi geçersiz.");
  }
  if (
    text.length === 0 ||
    text.length > 2 * 1024 * 1024 ||
    !/<svg[\s>]/i.test(text) ||
    /<script[\s>]|on[a-z]+\s*=|javascript:|data:text\/html|<foreignObject/i.test(text)
  ) {
    throw new Error("Güvenli olmayan SVG reddedildi.");
  }
  return Uint8Array.from(new TextEncoder().encode(text));
}

/** Base64 görseli ilgili kovaya yükler ve herkese açık proxy adresini döner. */
export async function uploadRestaurantImage(input: {
  bucket: "product-images" | "business-images";
  restaurantId: string;
  fileName: string;
  contentType: string;
  base64: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const extension = EXTENSIONS[input.contentType] ?? "png";
  const safeName = `${randomUUID()}.${extension}`;
  const path = `${input.restaurantId}/${safeName}`;
  const binary = decodeValidatedImage(input.base64, input.contentType);

  const { error } = await supabaseAdmin.storage
    .from(input.bucket)
    .upload(path, binary, { contentType: input.contentType, upsert: false });
  if (error) throw new Error(error.message);

  return { path, url: `/api/public/media/${input.bucket}/${path}` };
}

/** Yalnızca yetkilendirilmiş işletmenin klasöründeki görseli siler.
 * Veritabanındaki yol güvenilir değildir; geçersiz/eski bağlantılar atlanır. */
export async function removeRestaurantImage(
  bucket: "product-images" | "business-images",
  restaurantId: string,
  path: string | null,
) {
  if (!path || !SAFE_MEDIA_PATH.test(path) || !path.startsWith(`${restaurantId}/`)) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { THUMB_WIDTHS, thumbStoragePath } = await import("./media-thumbs");
  // Kartların küçük kopyaları da (varsa) aynı yoldan türetilip silinir.
  const thumbs = Object.values(THUMB_WIDTHS).map((width) => thumbStoragePath(path, width));
  await supabaseAdmin.storage.from(bucket).remove([path, ...thumbs]);
}
