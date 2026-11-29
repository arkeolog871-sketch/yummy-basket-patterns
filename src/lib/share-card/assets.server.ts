/**
 * Kart çiziminin ikili dosyaları.
 *
 * Cloudflare Workers çalışma anında bayttan WebAssembly derlemeye izin
 * vermiyor; .wasm dosyaları modül olarak içe aktarılıyor (Nitro'nun
 * cloudflare hedefi bunları ayrı modül olarak çıkarır, Workers önceden
 * derler ve WebAssembly.Module olarak verir).
 */
import type { Font } from "satori/standalone";
import layoutWasm from "satori/yoga.wasm?module";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm?module";
import webpDecWasm from "@jsquash/webp/codec/dec/webp_dec.wasm?module";
import latin400 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff?inline";
import latin600 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff?inline";
import latin700 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff?inline";
import latin800 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-800-normal.woff?inline";
import ext400 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-400-normal.woff?inline";
import ext600 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-600-normal.woff?inline";
import ext700 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-700-normal.woff?inline";
import ext800 from "@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-800-normal.woff?inline";
import appIcon from "../../../public/app-icon-192.png?inline";
import type { ShareCardRuntime } from "@/lib/share-card/render";
import type { WebpDecoder } from "@/lib/share-card/images";
import { withWorkerLocation } from "@/lib/share-card/worker-location";

function dataUrlBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

type Weight = 400 | 600 | 700 | 800;

function font(name: string, weight: Weight, dataUrl: string): Font {
  const bytes = dataUrlBytes(dataUrl);
  return { name, weight, style: "normal", data: bytes.buffer as ArrayBuffer };
}

let runtime: ShareCardRuntime | null = null;

export function shareCardRuntime(): ShareCardRuntime {
  // Latin ve Latin-ext alt kümeleri ayrı adla yükleniyor: aynı adla
  // verilince satori ilk dosyada olmayan İ/ş/ğ/₺ için yedeğe geçmiyordu.
  runtime ??= {
    layoutWasm: layoutWasm,
    resvgWasm: resvgWasm,
    fonts: [
      font("Jakarta", 400, latin400),
      font("Jakarta", 600, latin600),
      font("Jakarta", 700, latin700),
      font("Jakarta", 800, latin800),
      font("JakartaExt", 400, ext400),
      font("JakartaExt", 600, ext600),
      font("JakartaExt", 700, ext700),
      font("JakartaExt", 800, ext800),
    ],
  };
  return runtime;
}

let webpReady: Promise<typeof import("@jsquash/webp/decode").default> | null = null;

export const decodeWebp: WebpDecoder = async (bytes) => {
  // Emscripten yükleyicisi başlarken `self.location.href` okuyor (bkz.
  // worker-location.ts); modül geçici `location` varken yüklenip başlatılır.
  webpReady ??= withWorkerLocation(async () => {
    const webp = await import("@jsquash/webp/decode");
    await webp.init(webpDecWasm);
    return webp.default;
  });
  webpReady.catch(() => {
    webpReady = null;
  });
  const decode = await webpReady;
  return decode(bytes);
};

export const appLogoDataUri: string = appIcon;
