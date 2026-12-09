import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reportAppError } from "@/lib/errors.functions";
import { isBotUserAgent, isForeignClientError } from "@/lib/error-noise";
import { isBenignMapRuntimeError } from "@/lib/map-errors";
import { isStaleChunkError, reloadForStaleChunk } from "@/lib/stale-chunk-reload";

/** Tarayıcıda oluşan çalışma zamanı hatalarını sistem hata kaydına gönderir. */
export function ErrorCollector() {
  const report = useServerFn(reportAppError);

  useEffect(() => {
    const seen = new Set<string>();

    const send = (message: string, stack?: string) => {
      const text = message.trim();
      if (!text || seen.has(text)) return;
      if (isForeignClientError(text) || isBotUserAgent(navigator.userAgent)) return;
      // Harita kapanırken Leaflet'in yarım kalan kaydırma/yakınlaştırma
      // adımı (_leaflet_pos): harita zaten ekrandan gitmiş, kullanıcı bir şey
      // görmüyor. map-errors bunu zararsız sayıyordu ama kayda yine düşüyordu.
      if (isBenignMapRuntimeError(text, stack)) return;
      // Yeni sürüm yayınlandıktan sonra eski dosya bulunamadı: sayfa kendini
      // yenileyip yeni sürüme geçer, hata değil. Yenileme yapılamadıysa
      // (30 sn içinde ikinci kez) gerçekten kaydedilir.
      if (isStaleChunkError(text) && reloadForStaleChunk()) return;
      seen.add(text);
      void report({
        data: {
          message: text.slice(0, 1_000),
          ...(stack ? { stack: stack.slice(0, 8_000) } : {}),
          path: window.location.pathname + window.location.search,
        },
      }).catch(() => undefined);
    };

    const onError = (event: ErrorEvent) => {
      const error = event.error as (Error & { cause?: unknown }) | undefined;
      // React'in toparlanabilir hataları (#418, #520…) asıl sebebi `cause`
      // içinde taşıyor; yalnız sarmalayıcı mesaj kaydedilince sebep
      // okunamıyordu.
      const cause =
        error?.cause instanceof Error
          ? ` — sebep: ${error.cause.message}`
          : typeof error?.cause === "string"
            ? ` — sebep: ${error.cause}`
            : "";
      send(`${error?.message ?? event.message}${cause}`, error?.stack);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      if (reason instanceof Error) send(reason.message, reason.stack);
      else send(typeof reason === "string" ? reason : "Beklenmeyen bir hata oluştu");
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [report]);

  return null;
}
