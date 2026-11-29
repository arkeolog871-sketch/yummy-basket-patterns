import { createFileRoute } from "@tanstack/react-router";
import { businessShareImage } from "@/lib/share";
import { withWorkerLocation } from "@/lib/share-card/worker-location";

const SLUG = /^[a-z0-9-]{1,80}$/;
const CACHE_SECONDS = 60 * 60 * 24;

type EdgeCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

function edgeCache(): EdgeCache | null {
  const store = (globalThis as { caches?: { default?: EdgeCache } }).caches;
  return store?.default ?? null;
}

/**
 * İşletme sayfasının paylaşım kartı (og:image). Sayfanın görünümü: kapak,
 * logo ve ad, puan/saat, telefon, menüden ürünler. 1080×1350 JPEG.
 *
 * Çizim yüzlerce ms sürüyor; sonuç Cloudflare önbelleğinde 1 gün tutulur.
 * Önbellek anahtarı işletmenin güncellenme zamanını içerir (?v=), işletme
 * bilgisi değişince yeni kart çizilir. Çizim herhangi bir nedenle
 * başarısız olursa kapak görseline yönlendirilir: önizleme hiç görselsiz
 * kalmaz.
 */
export const Route = createFileRoute("/api/public/share-card/$slug")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const slug = (params.slug ?? "").replace(/\.jpg$/i, "");
        if (!SLUG.test(slug)) return new Response("Not found", { status: 404 });

        const cache = edgeCache();
        const cacheKey = new Request(new URL(request.url).toString(), { method: "GET" });
        if (cache) {
          const hit = await cache.match(cacheKey).catch(() => undefined);
          if (hit) return hit;
        }

        let fallbackImage: string | null = null;
        try {
          // Paketleyici wasm modüllerini kütüphanelerle aynı parçaya koyuyor;
          // satori o parça yüklenir yüklenmez `self.location` okuduğu için
          // içe aktarma da geçici `location` varken yapılır.
          const [{ loadShareCardData }, assets, { renderShareCardJpeg }] = await withWorkerLocation(
            () =>
              Promise.all([
                import("@/lib/share-card/data.server"),
                import("@/lib/share-card/assets.server"),
                import("@/lib/share-card/render"),
              ]),
          );

          const source = await loadShareCardData(slug, {
            decodeWebp: assets.decodeWebp,
            appLogo: assets.appLogoDataUri,
          });
          if (!source) return new Response("Not found", { status: 404 });
          fallbackImage = source.fallbackImage;
          const jpeg = await renderShareCardJpeg(assets.shareCardRuntime(), source.data);
          const response = new Response(new Uint8Array(jpeg), {
            headers: {
              "Content-Type": "image/jpeg",
              "Cache-Control": `public, max-age=${CACHE_SECONDS}`,
              "X-Content-Type-Options": "nosniff",
            },
          });
          if (cache) await cache.put(cacheKey, response.clone()).catch(() => undefined);
          return response;
        } catch (error) {
          console.error("[share-card] çizim başarısız", slug, error);
          const fallback =
            fallbackImage ?? businessShareImage({ cover_image_url: null, logo_url: null });
          return new Response(null, {
            status: 302,
            headers: { Location: fallback, "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});
