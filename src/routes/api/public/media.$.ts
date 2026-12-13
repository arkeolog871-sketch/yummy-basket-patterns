import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/media/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const splat = params._splat ?? "";
        if (!splat || splat.includes("..") || splat.includes("\\")) {
          return new Response("Not found", { status: 404 });
        }

        const slash = splat.indexOf("/");
        const bucket = slash === -1 ? "" : splat.slice(0, slash);
        const path = slash === -1 ? "" : splat.slice(slash + 1);
        const { ALLOWED_MEDIA_BUCKETS, SAFE_MEDIA_PATH } =
          await import("@/lib/vendor-media.server");
        if (!ALLOWED_MEDIA_BUCKETS.has(bucket) || !SAFE_MEDIA_PATH.test(path)) {
          return new Response("Not found", { status: 404 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { parseThumbWidth, thumbStoragePath } = await import("@/lib/media-thumbs");
        // Yalnız hâlâ kullanılan (ya da yeni yüklenmiş) görsel sunulur:
        // değiştirilen/kaldırılan görsel eski bağlantısıyla açılamaz.
        const servable = await supabaseAdmin.rpc("media_object_servable", {
          p_bucket: bucket,
          p_path: path,
        });
        if (servable.error || servable.data !== true) {
          if (servable.error) console.error("[media] kullanım denetimi", servable.error.message);
          return new Response("Not found", {
            status: 404,
            headers: { "Cache-Control": "no-store" },
          });
        }
        const storage = supabaseAdmin.storage.from(bucket);

        // `?w=640` gibi: kartlar için saklanan küçük kopya (bkz. media-thumbs.ts).
        // Kopya henüz yoksa orijinal döner ama kısa önbellekle; kopya
        // üretilince birkaç dakika içinde küçüğü gelmeye başlar.
        const width = parseThumbWidth(new URL(request.url).searchParams.get("w"));
        let thumbMissing = false;
        if (width) {
          const thumb = await storage.download(thumbStoragePath(path, width));
          if (!thumb.error && thumb.data) return mediaResponse(thumb.data, IMMUTABLE);
          thumbMissing = true;
        }

        const { data, error } = await storage.download(path);
        if (error || !data) return new Response("Not found", { status: 404 });
        return mediaResponse(data, thumbMissing ? "public, max-age=600" : IMMUTABLE);
      },
    },
  },
});

// Dosya adı yükleme başına rastgele üretiliyor (bkz. uploadRestaurantImage);
// aynı yol her zaman aynı içeriği döner, bu yüzden sonsuza kadar
// önbelleklenebilir — yeniden yükleme her zaman yeni bir yol üretir.
const IMMUTABLE = "public, max-age=31536000, immutable";

async function mediaResponse(data: Blob, cacheControl: string): Promise<Response> {
  return new Response(await data.arrayBuffer(), {
    headers: {
      "Content-Type": data.type || "application/octet-stream",
      "Cache-Control": cacheControl,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
