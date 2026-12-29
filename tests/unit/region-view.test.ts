import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { businessesInRegion, pickVisitorRegion, regionLabel } from "@/lib/region-view";
import {
  chooseRegion,
  detectRegion,
  getRegionState,
  loadSavedRegion,
  resetRegionForTests,
} from "@/lib/region-store";

const at = (district: string, latitude: number | null = null, longitude: number | null = null) => ({
  name: district,
  city: "Diyarbakır",
  district,
  latitude,
  longitude,
});
const list = [
  at("Silvan", 38.14, 41.01),
  at("Sur", 37.91, 40.23),
  at("Ergani", 38.26, 39.76),
  at("Kayapınar", 37.94, 40.18),
  at("Bismil", 37.85, 40.66),
];
const names = (district: string, city = "DİYARBAKIR") =>
  businessesInRegion(list, { city, district }).map((row) => row.name);

describe("bölgeye göre işletme listesi", () => {
  it("taşra ilçesi yalnız kendi işletmelerini görür", () => {
    expect(names("SİLVAN")).toEqual(["Silvan"]);
    expect(names("ERGANİ")).toEqual(["Ergani"]);
  });
  it("merkez ilçeler birbirini görür, kendi ilçesi önce gelir", () => {
    expect(names("KAYAPINAR")).toEqual(["Kayapınar", "Sur"]);
    expect(names("BAĞLAR")).toEqual(["Sur", "Kayapınar"]);
  });
  it("başka ilin aynı adlı ilçesi karışmaz", () => {
    expect(names("YENİŞEHİR", "MERSİN")).toEqual([]);
  });
  it("bölge bilinmiyorsa liste süzülmez", () => {
    expect(businessesInRegion(list, null)).toBe(list);
  });
  it("kayıt ve hizmet bölgesi yazımı aynı etikete düşer", () => {
    expect(regionLabel({ city: "Diyarbakır", district: "Silvan" })).toBe(
      regionLabel({ city: "DİYARBAKIR", district: "SİLVAN" }),
    );
  });
});

describe("konumdan bölge", () => {
  const batman = { city: "Batman", district: "Merkez" };
  it("ilçede işletme varsa o ilçe, merkezde işletmesiz ilçe de kendisi", () => {
    const sur = { city: "Diyarbakır", district: "Sur" };
    const baglar = { city: "Diyarbakır", district: "Bağlar" };
    expect(pickVisitorRegion(sur, { lat: 37.91, lng: 40.23 }, list)).toEqual(sur);
    expect(pickVisitorRegion(baglar, { lat: 37.91, lng: 40.2 }, list)).toEqual(baglar);
  });
  it("işletme yoksa en yakın işletmenin ilçesi", () => {
    expect(pickVisitorRegion(batman, { lat: 37.88, lng: 41.13 }, list)?.district).toBe("Silvan");
  });
});

describe("bölge seçimi", () => {
  const silvan = { city: "Diyarbakır", district: "Silvan" };
  const store = new Map<string, string>();
  let geo: (ok: (p: unknown) => void, fail: (e: unknown) => void) => void;
  beforeEach(() => {
    resetRegionForTests();
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    geo = (ok) => ok({ coords: { latitude: 38.142191, longitude: 41.011058 } });
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition: (ok: never, fail: never) => geo(ok, fail) },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("konumdan bulur, yuvarlanmış konum gönderir, koordinat saklamaz", async () => {
    const lookup = vi.fn(async () => ({ place: silvan, region: silvan }));
    expect(await detectRegion(lookup)).toBe(true);
    expect(lookup).toHaveBeenCalledWith({ lat: 38.142, lng: 41.011 });
    expect(getRegionState()).toEqual({ ready: true, mode: "auto", region: silvan, place: null });
    expect([...store.values()].join()).not.toContain("38.1");
  });
  it("izin verilmezse liste açılır, bölge boş kalır", async () => {
    geo = (_ok, fail) => fail(new Error("denied"));
    expect(await detectRegion(vi.fn())).toBe(false);
    expect(getRegionState()).toMatchObject({ ready: true, region: null });
  });
  it("elle seçim saklanır ve konum onu ezmez", async () => {
    chooseRegion({ city: "DİYARBAKIR", district: "LİCE" });
    resetRegionForTests();
    loadSavedRegion();
    const lookup = vi.fn();
    await detectRegion(lookup);
    expect(lookup).not.toHaveBeenCalled();
    expect(getRegionState()).toMatchObject({ mode: "manual", region: { district: "LİCE" } });
  });
  it("konum aranırken yapılan seçim korunur", async () => {
    await detectRegion(async () => {
      chooseRegion({ city: "DİYARBAKIR", district: "LİCE" });
      return { place: silvan, region: silvan };
    });
    expect(getRegionState().region?.district).toBe("LİCE");
  });
  it("konumuma göre denince elle seçim bırakılır", async () => {
    chooseRegion({ city: "DİYARBAKIR", district: "LİCE" });
    await detectRegion(async () => ({ place: silvan, region: silvan }), true);
    expect(getRegionState()).toMatchObject({ mode: "auto", region: silvan });
  });
});
