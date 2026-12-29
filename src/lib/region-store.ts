/**
 * Müşterinin seçili bölgesi (yalnız tarayıcı).
 *
 * - "auto": bölge konumdan bulunur; son bulunan bölge saklanır ki sonraki
 *   açılışta liste beklemeden doğru bölgeyle çizilsin.
 * - "manual": müşteri başlıktan bölge seçti; "Konumuma göre" diyene kadar geçerli.
 *
 * Koordinat saklanmaz; sunucuya yaklaşık 100 m'ye yuvarlanarak gider.
 */
import type { RegionArea } from "./application-region";
import type { VisitorRegion } from "./visitor-region.functions";

export type RegionState = {
  /** false: bölge henüz bilinmiyor, liste bekletilir. */
  ready: boolean;
  mode: "auto" | "manual";
  region: RegionArea | null;
  /** Bulunulan ilçe `region`'dan farklıysa (orada işletme yok) dolu. */
  place: RegionArea | null;
};

const STORAGE_KEY = "supercep.bolge";
/** Konum izni sorusu yanıtsız kalırsa liste sonsuza kadar beklemesin. */
export const DETECT_WAIT_MS = 8_000;
const REDETECT_AFTER_MS = 5 * 60_000;

export const PENDING_REGION: RegionState = {
  ready: false,
  mode: "auto",
  region: null,
  place: null,
};

let state = PENDING_REGION;
let loaded = false;
let lastDetectedAt = 0;
let attempt = 0;
const listeners = new Set<() => void>();

function set(next: RegionState) {
  state = next;
  for (const listener of listeners) listener();
}

function isRegion(value: unknown): value is RegionArea {
  const region = value as RegionArea | null;
  return Boolean(region && typeof region.city === "string" && typeof region.district === "string");
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: state.mode, region: state.region }));
  } catch {
    // Depolama kapalı olsa da seçim bu oturumda çalışır.
  }
}

export const getRegionState = () => state;
export const getServerRegionState = () => PENDING_REGION;

export function subscribeRegion(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Saklanan seçimi okur. Sayfa sunucu HTML'ine bağlandıktan sonra çağrılır. */
export function loadSavedRegion() {
  if (loaded) return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as {
      mode?: unknown;
      region?: unknown;
    } | null;
    if (saved && isRegion(saved.region)) {
      set({
        ready: true,
        mode: saved.mode === "manual" ? "manual" : "auto",
        region: saved.region,
        place: null,
      });
    }
  } catch {
    // Bozuk kayıt yok sayılır.
  }
}

export function chooseRegion(region: RegionArea) {
  attempt += 1;
  loaded = true;
  set({
    ready: true,
    mode: "manual",
    region: { city: region.city, district: region.district },
    place: null,
  });
  save();
}

type Lookup = (point: { lat: number; lng: number }) => Promise<VisitorRegion | null>;

/**
 * Konumdan bölgeyi bulur. `force`: müşteri "Konumuma göre" dedi. Konum
 * alınamazsa eldeki bölge korunur; hiç bölge yoksa müşteri seçene kadar
 * bütün işletmeler görünür. Bölge bulunduysa true döner.
 */
export async function detectRegion(lookup: Lookup, force = false): Promise<boolean> {
  loadSavedRegion();
  if (!force && (state.mode === "manual" || Date.now() - lastDetectedAt < REDETECT_AFTER_MS)) {
    return state.region !== null;
  }
  lastDetectedAt = Date.now();
  const current = ++attempt;
  const settle = () => {
    if (current === attempt && !state.ready) set({ ...state, ready: true });
  };
  const timer = setTimeout(settle, DETECT_WAIT_MS);
  try {
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(new Error("no_geolocation"));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        timeout: 15_000,
        maximumAge: 5 * 60_000,
      });
    });
    const round = (value: number) => Math.round(value * 1000) / 1000;
    const found = await lookup({
      lat: round(position.coords.latitude),
      lng: round(position.coords.longitude),
    });
    // Bu arada müşteri elle bölge seçtiyse seçimi ezme.
    if (current !== attempt) return true;
    if (!found?.region) return false;
    const moved =
      found.place !== null &&
      (found.place.city !== found.region.city || found.place.district !== found.region.district);
    set({ ready: true, mode: "auto", region: found.region, place: moved ? found.place : null });
    save();
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    settle();
  }
}

/** Yalnız testler için. */
export function resetRegionForTests() {
  state = PENDING_REGION;
  loaded = false;
  lastDetectedAt = 0;
  attempt = 0;
  listeners.clear();
}
