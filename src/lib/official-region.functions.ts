import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { OfficialRegionResult } from "./official-region";

/** Başvuru haritasındaki noktayı resmî MİDAS ilçe sınırlarıyla doğrular. */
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
