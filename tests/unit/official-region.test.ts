import { describe, expect, it } from "vitest";
import {
  assertOfficialRegionMatches,
  OFFICIAL_REGION_OUTSIDE_MESSAGE,
  OFFICIAL_REGION_UNAVAILABLE_MESSAGE,
  parseOfficialRegionPayload,
  pointInOfficialGeometry,
} from "@/lib/official-region";
import { buildMidasDistrictUrl } from "@/lib/official-region.server";

const silvan = { city: "Diyarbakır", district: "Silvan" };
const square = [
  [
    [40, 37],
    [42, 37],
    [42, 39],
    [40, 39],
    [40, 37],
  ],
];
const feature = {
  type: "Feature",
  geometry: { type: "Polygon" as const, coordinates: square },
  properties: { IL_ADI: "DİYARBAKIR", ILCE_ADI: "SİLVAN" },
};

describe("resmî MİDAS ilçe sınırı", () => {
  it("nokta poligon içindeyse resmî il ve ilçeyi döndürür", () => {
    expect(parseOfficialRegionPayload({ features: [feature] }, 38, 41)).toEqual({
      status: "found",
      city: "Diyarbakır",
      district: "Silvan",
    });
  });

  it("BBOX adayı gelse bile nokta poligon dışındaysa kabul etmez", () => {
    expect(parseOfficialRegionPayload({ features: [feature] }, 40, 41)).toEqual({
      status: "outside",
    });
  });

  it("poligonun deliği bölge içi sayılmaz", () => {
    const outer = square[0];
    if (!outer) throw new Error("Test poligonu eksik");
    const withHole = [
      outer,
      [
        [40.9, 37.9],
        [41.1, 37.9],
        [41.1, 38.1],
        [40.9, 38.1],
        [40.9, 37.9],
      ],
    ];
    expect(pointInOfficialGeometry(41, 38, { type: "Polygon", coordinates: withHole })).toBe(false);
    expect(pointInOfficialGeometry(41.5, 38, { type: "Polygon", coordinates: withHole })).toBe(true);
  });

  it("MultiPolygon içindeki nokta bulunur", () => {
    expect(
      pointInOfficialGeometry(41, 38, { type: "MultiPolygon", coordinates: [square] }),
    ).toBe(true);
  });

  it("resmî servis yanıt vermezse başvuruyu durdurur", () => {
    expect(() => assertOfficialRegionMatches({ status: "unavailable" }, silvan)).toThrow(
      OFFICIAL_REGION_UNAVAILABLE_MESSAGE,
    );
  });

  it("resmî sınırlarda bulunamayan nokta başvuruyu durdurur", () => {
    expect(() => assertOfficialRegionMatches({ status: "outside" }, silvan)).toThrow(
      OFFICIAL_REGION_OUTSIDE_MESSAGE,
    );
  });

  it("başka ilçedeki nokta başvurulan bölgeye kabul edilmez", () => {
    expect(() =>
      assertOfficialRegionMatches(
        { status: "found", city: "Diyarbakır", district: "Sur" },
        silvan,
      ),
    ).toThrow("Sur");
  });

  it("doğru resmî bölge geçer", () => {
    expect(() =>
      assertOfficialRegionMatches(
        { status: "found", city: "Diyarbakır", district: "Silvan" },
        silvan,
      ),
    ).not.toThrow();
  });

  it("WFS isteğinde enlem ve boylam doğru sırayla küçük BBOX olarak gönderilir", () => {
    const url = new URL(buildMidasDistrictUrl(38.1393, 41.0012));
    expect(url.searchParams.get("TYPENAME")).toBe("midas_tucbs:midas_ilce");
    expect(url.searchParams.get("BBOX")).toBe("41.001190,38.139290,41.001210,38.139310");
  });
});
