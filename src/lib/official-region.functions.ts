import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OfficialRegionResult } from "./official-region";

/** Yaklaşık 6 MB: tek ilçenin tam ayrıntılı sınırı bunun çok altındadır. */
const MAX_BOUNDARY_JSON_LENGTH = 6_000_000;

/** Başvuru haritasındaki noktayı resmî ilçe sınırlarıyla doğrular. */
export const officialRegionAtPoint = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  )
  .handler(async ({ data }): Promise<OfficialRegionResult> => {
    const { allowRateLimited } = await import("./rate-limit.server");
    if (!(await allowRateLimited("official-region", 20, 60 * 1000))) {
      return { status: "unavailable" };
    }
    const { lookupOfficialRegion } = await import("./official-region.server");
    return lookupOfficialRegion(data["lat"], data["lng"]);
  });

/** Kurucu paneli: hangi bölgenin resmî sınırı kayıtlı? */
export const listOfficialBoundaries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    const { listOfficialBoundaryStatuses } = await import("./official-region.server");
    return listOfficialBoundaryStatuses();
  });

/** Kurucu paneli: resmî kaynaktan indirilen ilçe sınırını kaydeder. */
export const uploadOfficialBoundary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      areaId: z.string().uuid(),
      geometryJson: z.string().min(20).max(MAX_BOUNDARY_JSON_LENGTH),
      fileName: z.string().trim().max(200).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    const { audited } = await import("./audit.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    let geometry: unknown;
    try {
      geometry = JSON.parse(data.geometryJson);
    } catch {
      throw new Error("Sınır dosyası okunamadı.");
    }
    return audited(
      {
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "official_boundary.upload",
        entity: "official_region_boundaries",
        entityId: data.areaId,
        detail: { fileName: data.fileName },
      },
      async () => {
        const { saveUploadedBoundary } = await import("./official-region.server");
        return saveUploadedBoundary({
          areaId: data.areaId,
          geometry,
          fileName: data.fileName,
          userId: context.userId,
        });
      },
    );
  });

/** Kurucu paneli: sınırı canlı MİDAS servisinden almayı dener. */
export const refreshOfficialBoundary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ areaId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    const { fetchBoundaryFromMidas } = await import("./official-region.server");
    const saved = await fetchBoundaryFromMidas(data.areaId);
    return { saved };
  });
