import { createElement } from "react";
import type { Font } from "satori/standalone";
import jpeg from "jpeg-js";
import { withWorkerLocation } from "@/lib/share-card/worker-location";
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  ShareCard,
  type ShareCardData,
} from "@/lib/share-card/card";

export type ShareCardRuntime = {
  /** satori/yoga.wasm — WebAssembly.Module (Workers) ya da bayt dizisi (Node). */
  layoutWasm: WebAssembly.Module | BufferSource;
  /** @resvg/resvg-wasm/index_bg.wasm */
  resvgWasm: WebAssembly.Module | BufferSource;
  fonts: Font[];
};

type Engines = {
  satori: typeof import("satori/standalone").default;
  Resvg: typeof import("@resvg/resvg-wasm").Resvg;
};

let ready: Promise<Engines> | null = null;

/**
 * satori, modülü yüklenir yüklenmez (init'ten önce) `self.location.href`
 * okuyor; bu yüzden statik değil, geçici `location` varken içe aktarılıyor.
 */
function ensureReady(runtime: ShareCardRuntime): Promise<Engines> {
  ready ??= withWorkerLocation(async () => {
    const [satoriModule, resvgModule] = await Promise.all([
      import("satori/standalone"),
      import("@resvg/resvg-wasm"),
    ]);
    await Promise.all([
      satoriModule.init(runtime.layoutWasm),
      resvgModule.initWasm(runtime.resvgWasm),
    ]);
    return { satori: satoriModule.default, Resvg: resvgModule.Resvg };
  });
  // Başarısız başlatma bir sonraki istekte yeniden denensin.
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

/**
 * Kartı JPEG olarak çizer. PNG değil: fotoğraflı 1080×1350 bir PNG 1–2 MB
 * tutuyor; WhatsApp 600 KB üstündeki önizleme görselini büyük göstermiyor.
 */
export async function renderShareCardJpeg(
  runtime: ShareCardRuntime,
  data: ShareCardData,
): Promise<Uint8Array> {
  const { satori, Resvg } = await ensureReady(runtime);
  const svg = await satori(createElement(ShareCard, { data }), {
    width: SHARE_CARD_WIDTH,
    height: SHARE_CARD_HEIGHT,
    fonts: runtime.fonts,
  });
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: SHARE_CARD_WIDTH },
    font: { loadSystemFonts: false },
  });
  const rendered = resvg.render();
  const rgba = rendered.pixels;
  const width = rendered.width;
  const height = rendered.height;
  rendered.free();
  resvg.free();
  const encoded = jpeg.encode({ data: rgba, width, height }, 84);
  return new Uint8Array(encoded.data.buffer, encoded.data.byteOffset, encoded.data.byteLength);
}
