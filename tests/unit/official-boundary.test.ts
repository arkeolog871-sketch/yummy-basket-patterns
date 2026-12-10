import { describe, expect, it } from "vitest";
import {
  batchDistrictBoundaries,
  checkBoundaryGeometry,
  extractDistrictBoundaries,
  PROVINCES_BY_PLATE,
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

describe("bütün Türkiye ilçe sınırı dosyası", () => {
  const square = (lng: number, lat: number) => ({
    type: "Polygon",
    coordinates: [
      [
        [lng, lat],
        [lng + 0.2, lat],
        [lng + 0.2, lat + 0.2],
        [lng, lat + 0.2],
        [lng, lat],
      ],
    ],
  });
  const feature = (properties: Record<string, unknown>, geometry: unknown) => ({
    type: "Feature",
    properties,
    geometry,
  });

  it("81 il plaka sırasıyla tanımlıdır", () => {
    expect(PROVINCES_BY_PLATE).toHaveLength(81);
    expect(PROVINCES_BY_PLATE[20]).toBe("Diyarbakır");
    expect(PROVINCES_BY_PLATE[33]).toBe("İstanbul");
    expect(PROVINCES_BY_PLATE[80]).toBe("Düzce");
  });

  it("il merkezi ve diğer ilçeler adlarıyla çıkarılır; il adı yoksa plaka kodu kullanılır", () => {
    const result = extractDistrictBoundaries({
      type: "FeatureCollection",
      features: [
        feature({ IL_ADI: "DİYARBAKIR", ILCE_ADI: "SİLVAN" }, square(40.9, 38.0)),
        feature({ IL_ADI: "BİLECİK", ILCE_ADI: "MERKEZ" }, square(29.9, 40.1)),
        feature({ il_kodu: 72, ad: "KOZLUK" }, square(41.4, 38.1)),
        feature({ foo: "bar" }, square(30, 39)),
        feature({ IL_ADI: "VAN", ILCE_ADI: "ERCİŞ" }, { type: "Point", coordinates: [43, 39] }),
      ],
    });
    expect(result.items.map((item) => `${item.city}/${item.district}`)).toEqual([
      "Diyarbakır/Silvan",
      "Bilecik/Merkez",
      "Batman/KOZLUK",
    ]);
    expect(result.unnamed).toBe(1);
    expect(result.invalid).toBe(1);
  });

  it("aynı ilçenin parçaları tek kayıtta birleşir", () => {
    const result = extractDistrictBoundaries({
      features: [
        feature({ IL_ADI: "BALIKESİR", ILCE_ADI: "MARMARA" }, square(27.5, 40.6)),
        feature({ IL_ADI: "BALIKESİR", ILCE_ADI: "MARMARA" }, square(27.8, 40.5)),
      ],
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.geometry.type).toBe("MultiPolygon");
    expect(result.items[0]?.geometry.coordinates).toHaveLength(2);
  });

  it("ülke dosyası [enlem, boylam] sırasındaysa bütün sınırlar çevrilir", () => {
    const features = [];
    for (let index = 0; index < 60; index += 1) {
      // boylam 26..44, enlem 36..41 arası dağılmış; dosyada ters sırada
      const lng = 26 + (index % 30) * 0.6;
      const lat = 36 + (index % 5);
      const swappedSquare = square(lat, lng);
      features.push(feature({ IL_ADI: `İL${index}`, ILCE_ADI: `İLÇE${index}` }, swappedSquare));
    }
    const result = extractDistrictBoundaries({ features });
    expect(result.swapped).toBe(true);
    expect(result.items).toHaveLength(60);
    expect(result.items[0]?.geometry.coordinates[0]?.[0]).toEqual([26, 36]);
  });

  it("yükleme parçaları sunucu sınırını aşmaz ve hiçbir ilçe kaybolmaz", () => {
    const { items } = extractDistrictBoundaries({
      features: [0, 1, 2, 3, 4].map((index) =>
        feature({ IL_ADI: "KONYA", ILCE_ADI: `İLÇE ${index}` }, square(32 + index * 0.3, 37.5)),
      ),
    });
    const one = JSON.stringify(items[0]?.geometry).length;
    const batches = batchDistrictBoundaries(items, one * 2 + 20);
    expect(batches.map((batch) => batch.length)).toEqual([2, 2, 1]);
    expect(batches.flat()).toHaveLength(5);
  });
});

describe("sınır dosyasının kaynağı", () => {
  it("OpenStreetMap'ten üretilmiş dosya resmî dosya sayılmaz", async () => {
    const { boundaryFileSource, boundarySourceLabel } = await import("@/lib/official-boundary");
    expect(
      boundaryFileSource({ attribution: "© OpenStreetMap katkıcıları, ODbL 1.0", features: [] }),
    ).toBe("openstreetmap");
    expect(boundaryFileSource({ source: "OSM data 2026-09-26" })).toBe("openstreetmap");
    expect(boundaryFileSource({ features: [] })).toBe("founder_upload");
    expect(boundarySourceLabel("openstreetmap")).not.toMatch(/resm/i);
    expect(boundarySourceLabel("openstreetmap")).toContain("OpenStreetMap");
  });
});
