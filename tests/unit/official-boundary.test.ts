import { describe, expect, it } from "vitest";
import {
  checkBoundaryGeometry,
  fitBoundaryToKnownPoints,
  normalizeBoundaryGeometry,
  pickBoundaryFeature,
} from "@/lib/official-boundary";
import {
  findStoredOfficialRegion,
  resolveOfficialRegion,
  storedBoundariesCoverAreas,
  type OfficialGeometry,
} from "@/lib/official-region";

const silvan = { city: "Diyarbakır", district: "Silvan" };
// [boylam, enlem]: 40.9–41.2 doğu, 38.0–38.3 kuzey
const silvanSquare: OfficialGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [40.9, 38.0],
      [41.2, 38.0],
      [41.2, 38.3],
      [40.9, 38.3],
      [40.9, 38.0],
    ],
  ],
};
const inSilvan = { lat: 38.14, lng: 41.0 };
const inSur = { lat: 37.91, lng: 40.24 };

describe("kayıtlı resmî sınırla doğrulama (MİDAS yanıt vermese de)", () => {
  const stored = [{ ...silvan, geometry: silvanSquare }];

  it("nokta kayıtlı sınırın içindeyse canlı servis olmadan ilçe bulunur", () => {
    const storedMatch = findStoredOfficialRegion(stored, inSilvan.lat, inSilvan.lng);
    expect(resolveOfficialRegion({ storedMatch, live: null, allAreasStored: true })).toEqual({
      status: "found",
      city: "Diyarbakır",
      district: "Silvan",
    });
  });

  it("bütün bölgelerin sınırı kayıtlıyken dışarıdaki nokta kesin olarak bölge dışıdır", () => {
    const storedMatch = findStoredOfficialRegion(stored, inSur.lat, inSur.lng);
    expect(storedMatch).toBeNull();
    expect(
      resolveOfficialRegion({
        storedMatch,
        live: { status: "unavailable" },
        allAreasStored: true,
      }),
    ).toEqual({ status: "outside" });
  });

  it("sınırı kayıtlı olmayan bölge varken servis de yanıt vermezse karar verilmez", () => {
    expect(
      resolveOfficialRegion({
        storedMatch: null,
        live: { status: "unavailable" },
        allAreasStored: false,
      }),
    ).toEqual({ status: "unavailable" });
  });

  it("açık bölgelerin hepsi kayıtlı mı: yazım farkı sayılmaz, eksik bölge yakalanır", () => {
    expect(storedBoundariesCoverAreas([silvan], [{ city: "DİYARBAKIR", district: "SİLVAN" }])).toBe(
      true,
    );
    expect(
      storedBoundariesCoverAreas(
        [silvan, { city: "Diyarbakır", district: "Bismil" }],
        [{ city: "Diyarbakır", district: "Silvan" }],
      ),
    ).toBe(false);
    expect(storedBoundariesCoverAreas([], [])).toBe(false);
  });
});

describe("yüklenen resmî sınır dosyasının denetimi", () => {
  it("poligon olmayan ya da bozuk geometri kabul edilmez", () => {
    expect(normalizeBoundaryGeometry({ type: "Point", coordinates: [41, 38] })).toBeNull();
    expect(
      normalizeBoundaryGeometry({ type: "Polygon", coordinates: [[[41, 38], [41, "x"]]] }),
    ).toBeNull();
  });

  it("enlem/boylam olmayan (metre cinsinden) koordinatlar reddedilir", () => {
    const projected = normalizeBoundaryGeometry({
      type: "Polygon",
      coordinates: [
        [
          [4560000, 4590000],
          [4570000, 4590000],
          [4570000, 4600000],
          [4560000, 4590000],
        ],
      ],
    });
    expect(projected).not.toBeNull();
    if (projected) expect(checkBoundaryGeometry(projected)).toBe("not_wgs84");
  });

  it("ilçe için fazla geniş sınır (il/ülke katmanı) reddedilir", () => {
    const wide: OfficialGeometry = {
      type: "Polygon",
      coordinates: [
        [
          [30, 37],
          [40, 37],
          [40, 40],
          [30, 37],
        ],
      ],
    };
    expect(checkBoundaryGeometry(wide)).toBe("too_large");
    expect(checkBoundaryGeometry(silvanSquare)).toBeNull();
  });

  const businesses = [inSilvan, { lat: 38.15, lng: 41.01 }, { lat: 38.13, lng: 40.99 }];

  it("bölgedeki işletmeleri kapsayan sınır kabul edilir", () => {
    const fit = fitBoundaryToKnownPoints(silvanSquare, businesses);
    expect(fit).toMatchObject({ inside: 3, total: 3, swapped: false });
  });

  it("[enlem, boylam] sırasıyla gelen sınır çevrilerek kabul edilir", () => {
    const swappedInput: OfficialGeometry = {
      type: "Polygon",
      coordinates: [silvanSquare.coordinates[0]!.map(([lng, lat]) => [lat!, lng!])],
    };
    const fit = fitBoundaryToKnownPoints(swappedInput, businesses);
    expect(fit?.swapped).toBe(true);
    expect(fit?.geometry).toEqual(silvanSquare);
  });

  it("başka ilçenin sınırı bölgedeki işletmelerle uyuşmadığı için reddedilir", () => {
    const other: OfficialGeometry = {
      type: "Polygon",
      coordinates: [
        [
          [39.0, 37.0],
          [39.3, 37.0],
          [39.3, 37.3],
          [39.0, 37.3],
          [39.0, 37.0],
        ],
      ],
    };
    expect(fitBoundaryToKnownPoints(other, businesses)).toBeNull();
  });

  it("bütün Türkiye dosyasından ilçe, il adıyla birlikte seçilir", () => {
    const feature = (il: string, ilce: string, tag: number) => ({
      type: "Feature",
      properties: { IL_ADI: il, ILCE_ADI: ilce },
      geometry: { type: "Polygon", coordinates: [], tag },
    });
    const payload = {
      type: "FeatureCollection",
      features: [
        feature("DENİZLİ", "KALE", 1),
        feature("MALATYA", "KALE", 2),
        feature("DİYARBAKIR", "SİLVAN", 3),
      ],
    };
    const picked = pickBoundaryFeature(payload, silvan);
    expect(picked.ok && (picked.geometry as { tag: number }).tag).toBe(3);
    const kale = pickBoundaryFeature(payload, { city: "Malatya", district: "Kale" });
    expect(kale.ok && (kale.geometry as { tag: number }).tag).toBe(2);
    expect(pickBoundaryFeature(payload, { city: "Diyarbakır", district: "Bismil" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(pickBoundaryFeature({ type: "FeatureCollection", features: [] }, silvan)).toEqual({
      ok: false,
      reason: "no_features",
    });
  });
});
