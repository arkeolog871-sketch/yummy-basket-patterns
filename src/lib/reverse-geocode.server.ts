export type ReverseGeocodeResult = { address: string; district: string; city: string };

/** Koordinattan adres/ilçe/il (OpenStreetMap Nominatim). Bulunamazsa `null`. */
export async function lookupPlace(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=tr&addressdetails=1&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SilvanCebimde/1.0 (uygulamamcebimde.online)" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { address?: Partial<Record<string, string>> };
    const a = json.address ?? {};
    const street = [a["neighbourhood"] || a["suburb"] || a["quarter"], a["road"], a["house_number"]]
      .filter(Boolean)
      .join(", ");
    return {
      address: street,
      district: a["town"] || a["county"] || a["city_district"] || a["municipality"] || "",
      city: a["province"] || a["state"] || a["city"] || "",
    };
  } catch {
    return null;
  }
}
