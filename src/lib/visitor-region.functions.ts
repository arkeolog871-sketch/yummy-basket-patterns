import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type VisitorRegion = {
  /** Müşterinin bulunduğu ilçe; sınırların dışındaysa null. */
  place: { city: string; district: string } | null;
  /** Gösterilecek bölge; bulunduğu ilçede işletme yoksa en yakını. */
  region: { city: string; district: string } | null;
};

/** Ana sayfa: konumdan gösterilecek bölgeyi bulur. Sonuç alınamazsa null. */
export const visitorRegionAtPoint = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  )
  .handler(async ({ data }): Promise<VisitorRegion | null> => {
    const { allowRateLimited } = await import("./rate-limit.server");
    if (!(await allowRateLimited("visitor-region", 60, 60 * 1000))) return null;
    const { lookupVisitorRegion } = await import("./visitor-region.server");
    return lookupVisitorRegion(data["lat"], data["lng"]);
  });
