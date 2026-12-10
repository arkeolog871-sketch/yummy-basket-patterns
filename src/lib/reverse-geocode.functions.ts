import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type ReverseGeocodeResult = { address: string; district: string; city: string };

/** Koordinattan adres/ilçe/şehir (OpenStreetMap Nominatim, sunucudan). */
export const reverseGeocode = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  )
  .handler(async ({ data }): Promise<ReverseGeocodeResult | null> => {
    // Nominatim kullanım kuralı saniyede ~1 istek; tek bir adresin servisi
    // tüketip platformu engelletmemesi için IP başına sınır.
    const { allowRateLimited } = await import("./rate-limit.server");
    if (!(await allowRateLimited("reverse-geocode", 20, 60 * 1000))) return null;
    const { lookupPlace } = await import("./reverse-geocode.server");
    return lookupPlace(data["lat"], data["lng"]);
  });
