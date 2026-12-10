import { blobToBase64, shrinkImage } from "./image-resize";
import type { MissingThumbnail } from "./media-maintenance.functions";

export type ThumbnailResult = { path: string; width: number; status: "ok" | "skip" | "error" };

type SaveFn = (input: {
  data: {
    bucket: "business-images";
    path: string;
    width: number;
    contentType: "image/jpeg" | "image/png";
    base64: string;
  };
}) => Promise<unknown>;

/**
 * Eksik küçük kopyaları tarayıcıda üretip yükler (sırayla, ağı boğmadan).
 * Görsel zaten hedef boyuttan küçükse orijinal kopya olarak yazılır; böylece
 * bir sonraki taramada yeniden "eksik" görünmez.
 */
export async function generateThumbnails(
  items: MissingThumbnail[],
  save: SaveFn,
  options: { limit?: number; onProgress?: (result: ThumbnailResult, done: number) => void } = {},
): Promise<ThumbnailResult[]> {
  const results: ThumbnailResult[] = [];
  for (const item of items.slice(0, options.limit ?? items.length)) {
    let result: ThumbnailResult;
    try {
      const response = await fetch(item.url);
      if (!response.ok) throw new Error("indirilemedi");
      const blob = await response.blob();
      const type = blob.type || "image/jpeg";
      const shrunk = await shrinkImage(blob, type, item.width).catch(() => null);
      const output =
        shrunk ??
        ((type === "image/jpeg" || type === "image/png") && blob.size <= 400 * 1024
          ? { blob, contentType: type }
          : null);
      if (!output) {
        result = { path: item.path, width: item.width, status: "skip" };
      } else {
        await save({
          data: {
            bucket: item.bucket,
            path: item.path,
            width: item.width,
            contentType: output.contentType as "image/jpeg" | "image/png",
            base64: await blobToBase64(output.blob),
          },
        });
        result = { path: item.path, width: item.width, status: "ok" };
      }
    } catch {
      result = { path: item.path, width: item.width, status: "error" };
    }
    results.push(result);
    options.onProgress?.(result, results.length);
  }
  return results;
}
