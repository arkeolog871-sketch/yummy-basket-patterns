import { describe, expect, it } from "vitest";
import {
  checkApplicationRegion,
  displayRegionName,
  locationMatchesRegion,
} from "@/lib/application-region";

const areas = [{ city: "DİYARBAKIR", district: "SİLVAN" }];

describe("başvuruda il/ilçe denetimi", () => {
  it("doğru il ve ilçe kabul edilir ve tek yazımla saklanır", () => {
    expect(checkApplicationRegion(areas, "Diyarbakır", "Silvan")).toEqual({
      ok: true,
      city: "Diyarbakır",
      district: "Silvan",
    });
  });

  it("harf farkı olan yazımlar aynı bölgeye çevrilir", () => {
    for (const city of ["Diyarbakir", "Dıyarbakır", "DİYARBAKIR", " diyarbakır "]) {
      expect(checkApplicationRegion(areas, city, "silvan")).toEqual({
        ok: true,
        city: "Diyarbakır",
        district: "Silvan",
      });
    }
  });

  it("il ve ilçe ters yazılırsa kabul edilmez, iki alan da hatalı işaretlenir", () => {
    const result = checkApplicationRegion(areas, "Silvan", "Diyarbakır");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.city).toContain("Diyarbakır");
    expect(result.errors.district).toContain("Silvan");
  });

  it("yanlış il kabul edilmez ve il alanı hatalıdır", () => {
    const result = checkApplicationRegion(areas, "Batman", "Silvan");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.city).toBeTruthy();
    expect(result.errors.district).toBeUndefined();
  });

  it("yanlış ilçe kabul edilmez ve ilçe alanı hatalıdır", () => {
    const result = checkApplicationRegion(areas, "Diyarbakır", "Bismil");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.city).toBeUndefined();
    expect(result.errors.district).toBeTruthy();
  });

  it("boş alan kabul edilmez", () => {
    expect(checkApplicationRegion(areas, "", "Silvan").ok).toBe(false);
    expect(checkApplicationRegion(areas, "Diyarbakır", "").ok).toBe(false);
  });
});

describe("konum bazlı başvuru", () => {
  const region = { city: "Diyarbakır", district: "Silvan" };

  it("konum başvurulan bölgedeyse geçer", () => {
    expect(locationMatchesRegion({ city: "Diyarbakır", district: "Silvan" }, region)).toBe(true);
  });

  it("konum başka bölgedeyse başvuru yapılamaz", () => {
    expect(locationMatchesRegion({ city: "Diyarbakır", district: "Sur" }, region)).toBe(false);
    expect(locationMatchesRegion({ city: "Batman", district: "Merkez" }, region)).toBe(false);
  });

  it("konumun bölgesi bulunamadıysa denetlenemedi sayılır", () => {
    expect(locationMatchesRegion(null, region)).toBeNull();
    expect(locationMatchesRegion({ city: "", district: "" }, region)).toBeNull();
  });
});

describe("bölge adının yazımı", () => {
  it("büyük harfli ad Türkçe kurala göre düzeltilir", () => {
    expect(displayRegionName("DİYARBAKIR")).toBe("Diyarbakır");
    expect(displayRegionName("İDİL")).toBe("İdil");
  });
});
