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

/** Kurucu paneli: bütün Türkiye ilçe sınırı dosyasının bir parçasını kaydeder. */
export const uploadOfficialBoundaryBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      fileName: z.string().trim().max(200).nullable(),
      source: z.enum(["founder_upload", "openstreetmap"]).optional(),
      batchIndex: z.number().int().min(0).max(5000),
      totalDistricts: z.number().int().min(1).max(5000),
      items: z
        .array(
          z.object({
            city: z.string().trim().min(2).max(60),
            district: z.string().trim().min(2).max(60),
            geometryJson: z.string().min(20).max(MAX_BOUNDARY_JSON_LENGTH),
          }),
        )
        .min(1)
        .max(400),
    }),
  )
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);
    if (data.items.reduce((sum, item) => sum + item.geometryJson.length, 0) > MAX_BOUNDARY_JSON_LENGTH * 2) {
      throw new Error("Yükleme parçası çok büyük.");
    }
    const items = data.items.map((item) => {
      let geometry: unknown = null;
      try {
        geometry = JSON.parse(item.geometryJson);
      } catch {
        geometry = null;
      }
      return { city: item.city, district: item.district, geometry };
    });
    const { saveBoundaryBatch } = await import("./official-region.server");
    const result = await saveBoundaryBatch({
      items,
      fileName: data.fileName,
      userId: context.userId,
      source: data.source ?? "founder_upload",
    });
    if (data.batchIndex === 0) {
      const { logAudit } = await import("./audit.server");
      await logAudit({
        actorId: context.userId,
        actorEmail: (context.claims as { email?: string } | null)?.email ?? null,
        action: "official_boundary.bulk_upload",
        entity: "official_region_boundaries",
        entityId: null,
        detail: { fileName: data.fileName, totalDistricts: data.totalDistricts, source: data.source ?? "founder_upload" },
        status: "success",
      });
    }
    return result;
  });
