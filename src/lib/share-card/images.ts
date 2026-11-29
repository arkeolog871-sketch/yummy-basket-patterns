import jpeg from "jpeg-js";

/**
 * Kart çizicisi (satori + resvg) yalnızca PNG/JPEG/GIF okuyor; ürün
 * görsellerinin çoğu WebP (Kasım 2026: 253 görselin 245'i). WebP olanlar
 * çözülüp JPEG'e çevrilir; çözülemeyen görsel kartta baş harfle gösterilir.
 */

export type WebpDecoder = (
  bytes: ArrayBuffer,
) => Promise<{ data: Uint8ClampedArray; width: number; height: number }>;

type Kind = "png" | "jpeg" | "gif" | "webp" | null;

export function sniffImage(bytes: Uint8Array): Kind {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "gif";
  const riff = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
  const webp = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
  if (riff === "RIFF" && webp === "WEBP") return "webp";
  return null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function toDataUri(
  bytes: Uint8Array,
  decodeWebp: WebpDecoder,
): Promise<string | null> {
  const kind = sniffImage(bytes);
  if (kind === "png" || kind === "jpeg" || kind === "gif") {
    return `data:image/${kind};base64,${toBase64(bytes)}`;
  }
  if (kind === "webp") {
    const copy = bytes.slice().buffer;
    const decoded = await decodeWebp(copy);
    // JPEG'de saydamlık yok: saydam pikseller (logolarda sık) siyaha
    // dönmesin diye beyaz zemin üstüne yerleştirilir.
    const rgba = decoded.data;
    for (let i = 0; i < rgba.length; i += 4) {
      const alpha = rgba[i + 3]! / 255;
      if (alpha < 1) {
        rgba[i] = rgba[i]! * alpha + 255 * (1 - alpha);
        rgba[i + 1] = rgba[i + 1]! * alpha + 255 * (1 - alpha);
        rgba[i + 2] = rgba[i + 2]! * alpha + 255 * (1 - alpha);
        rgba[i + 3] = 255;
      }
    }
    const encoded = jpeg.encode({ data: rgba, width: decoded.width, height: decoded.height }, 86);
    const out = new Uint8Array(
      encoded.data.buffer,
      encoded.data.byteOffset,
      encoded.data.byteLength,
    );
    return `data:image/jpeg;base64,${toBase64(out)}`;
  }
  return null;
}
