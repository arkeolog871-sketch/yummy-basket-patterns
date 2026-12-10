import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MEDIA_MAX_DIMENSION, MAX_DIMENSION, type MediaUse } from "./image-resize";
import {
  THUMB_PREFIX,
  THUMB_WIDTHS,
  isThumbWidth,
  parseMediaUrl,
  thumbStoragePath,
  type ThumbKind,
} from "./media-thumbs";

export type ResizableMediaFile = {
  bucket: "business-images" | "product-images" | "banners";
  path: string;
  size: number;
  url: string;
  /** Görselin kullanıldığı yere göre en uzun kenar (bkz. MEDIA_MAX_DIMENSION). */
  maxDimension: number;
  use: MediaUse | "bilinmiyor";
};

const MEDIA_PREFIX = "/api/public/media/";

/** "/api/public/media/<kova>/<yol>" → "<kova>/<yol>"; başka adres → null. */
function mediaKey(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(MEDIA_PREFIX)) return null;
  return url.slice(MEDIA_PREFIX.length).split("?")[0] ?? null;
}

/** Görsel küçültme yalnızca yeni yüklemelerde devreye girdiği için (bkz.
 * ImageDropzone.tsx), daha önce yüklenmiş dosyaları listeler — kurucu paneli
 * bunları tarayıcıda küçültüp aynı yola geri yükler (bkz. reprocessMediaFile). */
export const listResizableMedia = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ALLOWED_MEDIA_BUCKETS } = await import("./vendor-media.server");

    // Her dosyanın nerede kullanıldığı: logo 40 piksel gösterilirken 1600
    // piksel saklanıyordu. Aynı dosya birden çok yerde kullanılıyorsa en
    // büyük sınır geçerli.
    const usage = new Map<string, MediaUse>();
    const note = (url: string | null | undefined, use: MediaUse) => {
      const key = mediaKey(url);
      if (!key) return;
      const previous = usage.get(key);
      if (!previous || MEDIA_MAX_DIMENSION[use] > MEDIA_MAX_DIMENSION[previous]) {
        usage.set(key, use);
      }
    };
    const [restaurants, items, media, ads] = await Promise.all([
      supabaseAdmin.from("restaurants").select("logo_url, cover_image_url"),
      supabaseAdmin.from("menu_items").select("image_url").like("image_url", `${MEDIA_PREFIX}%`),
      supabaseAdmin.from("business_media").select("url"),
      supabaseAdmin.from("advertisements").select("image_url"),
    ]);
    for (const row of restaurants.data ?? []) {
      note(row.logo_url, "logo");
      note(row.cover_image_url, "cover");
    }
    for (const row of items.data ?? []) note(row.image_url, "product");
    for (const row of media.data ?? []) note(row.url, "gallery");
    for (const row of ads.data ?? []) note(row.image_url, "banner");

    async function listAll(
      bucket: ResizableMediaFile["bucket"],
      prefix = "",
    ): Promise<ResizableMediaFile[]> {
      const { data, error } = await supabaseAdmin.storage
        .from(bucket)
        .list(prefix, { limit: 1000 });
      if (error) throw new Error(error.message);
      let out: ResizableMediaFile[] = [];
      for (const entry of data ?? []) {
        // Kartların küçük kopyaları ayrıca yönetiliyor (bkz. media-thumbs.ts).
        if (!prefix && entry.name === THUMB_PREFIX) continue;
        const path = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.id === null) {
          out = out.concat(await listAll(bucket, path));
        } else {
          const use = usage.get(`${bucket}/${path}`);
          out.push({
            bucket,
            path,
            size: entry.metadata?.size ?? 0,
            url: `${MEDIA_PREFIX}${bucket}/${path}`,
            use: use ?? "bilinmiyor",
            maxDimension: use ? MEDIA_MAX_DIMENSION[use] : MAX_DIMENSION,
          });
        }
      }
      return out;
    }

    let files: ResizableMediaFile[] = [];
    for (const bucket of ALLOWED_MEDIA_BUCKETS) {
      files = files.concat(await listAll(bucket as ResizableMediaFile["bucket"]));
    }
    return files.sort((a, b) => b.size - a.size);
  });

const reprocessSchema = z.object({
  bucket: z.enum(["business-images", "product-images", "banners"]),
  path: z.string().min(1).max(300),
  contentType: z.enum(["image/jpeg", "image/png"]),
  base64: z.string().min(16).max(6_000_000),
});

/** Kurucu panelinde tarayıcıda küçültülen bir görseli, aynı depolama yoluna
 * (üzerine yazarak) geri yükler — adres değişmediği için hiçbir işletme/ürün
 * kaydını güncellemek gerekmez. */
export const reprocessMediaFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => reprocessSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    const { SAFE_MEDIA_PATH, decodeValidatedImage } = await import("./vendor-media.server");
    if (!SAFE_MEDIA_PATH.test(data.path)) throw new Error("Geçersiz dosya yolu");

    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "media.reprocess",
        entity: "storage",
        entityId: `${data.bucket}/${data.path}`,
      },
      async () => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const binary = decodeValidatedImage(data.base64, data.contentType, 4 * 1024 * 1024);
        const { error } = await supabaseAdmin.storage
          .from(data.bucket)
          .upload(data.path, binary, { contentType: data.contentType, upsert: true });
        if (error) throw new Error(error.message);
        return { ok: true };
      },
    );
  });

export type MissingThumbnail = {
  bucket: "business-images";
  path: string;
  /** Orijinalin adresi (tarayıcı buradan indirip küçültür). */
  url: string;
  width: number;
};

/**
 * Kartlarda gösterilen (yayındaki işletmelerin) kapak ve logolarından küçük
 * kopyası olmayanlar. Kopyalar `_thumbs/<genişlik>/<işletme>/` klasörlerinde;
 * her işletme klasörü bir kez listelenir.
 */
export const listMissingThumbnails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { SAFE_MEDIA_PATH } = await import("./vendor-media.server");

    const { data: rows, error } = await supabaseAdmin
      .from("restaurants")
      .select("logo_url, cover_image_url")
      .eq("is_active", true)
      .limit(5000);
    if (error) throw new Error(error.message);

    const wanted = new Map<string, MissingThumbnail>();
    const want = (url: string | null, kind: ThumbKind) => {
      const media = parseMediaUrl(url);
      if (!media || media.bucket !== "business-images" || !SAFE_MEDIA_PATH.test(media.path)) return;
      const width = THUMB_WIDTHS[kind];
      wanted.set(`${width}:${media.path}`, {
        bucket: "business-images",
        path: media.path,
        url: `/api/public/media/business-images/${media.path}`,
        width,
      });
    };
    for (const row of rows ?? []) {
      want(row.cover_image_url, "card");
      want(row.logo_url, "logo");
    }

    const folders = new Set(
      [...wanted.values()].map((item) => {
        const folder = item.path.slice(0, item.path.lastIndexOf("/"));
        return `${THUMB_PREFIX}/${item.width}/${folder}`;
      }),
    );
    const existing = new Set<string>();
    const storage = supabaseAdmin.storage.from("business-images");
    const queue = [...folders];
    async function worker() {
      for (let folder = queue.shift(); folder; folder = queue.shift()) {
        const { data } = await storage.list(folder, { limit: 1000 });
        for (const entry of data ?? []) existing.add(`${folder}/${entry.name}`);
      }
    }
    await Promise.all(Array.from({ length: 8 }, worker));

    return [...wanted.values()].filter(
      (item) => !existing.has(thumbStoragePath(item.path, item.width)),
    );
  });

const thumbnailSchema = z.object({
  bucket: z.literal("business-images"),
  path: z.string().min(1).max(300),
  width: z.number().int().refine(isThumbWidth, "Geçersiz genişlik"),
  contentType: z.enum(["image/jpeg", "image/png"]),
  base64: z.string().min(16).max(700_000),
});

/** Tarayıcıda üretilen küçük kopyayı `_thumbs/<genişlik>/<yol>` altına yazar.
 * Orijinale dokunmaz; yol sunucuda türetilir, istemciden alınmaz. */
export const saveMediaThumbnail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => thumbnailSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    const { SAFE_MEDIA_PATH, decodeValidatedImage } = await import("./vendor-media.server");
    if (!SAFE_MEDIA_PATH.test(data.path)) throw new Error("Geçersiz dosya yolu");
    const binary = decodeValidatedImage(data.base64, data.contentType, 500 * 1024);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.storage
      .from(data.bucket)
      .upload(thumbStoragePath(data.path, data.width), binary, {
        contentType: data.contentType,
        upsert: true,
      });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
