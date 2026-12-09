/**
 * Yeni sürüm yayınlanınca eski sürümün dosyaları (/assets/*-HASH.js) sunucudan
 * kalkıyor (canlıda doğrulandı: eski dosyalar 404). Uygulama açıkken yayın
 * olursa kullanıcı başka sayfaya geçtiğinde telefon eski dosyayı istiyor,
 * bulamıyor: "Importing a module script failed" / "Failed to fetch dynamically
 * imported module" ve React #520. Böyle bir hatada sayfa bir kez kendiliğinden
 * yenilenir, yeni sürüm yüklenir. Yenileme döngüsüne girmemek için 30 sn
 * içinde ikinci kez yenilenmez (o durumda hata gerçekten kaydedilir).
 */

const RELOAD_KEY = "silvan.stale-chunk-reload-at";
const RELOAD_GUARD_MS = 30_000;

let reloading = false;

/** Bu sayfada eski dosya yüzünden yenileme başlatıldı mı? (hata kaydına düşmesin) */
export function isReloadingForStaleChunk(): boolean {
  return reloading;
}

const STALE_CHUNK_PATTERNS = [
  /Importing a module script failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
  /Loading chunk [\w-]+ failed/i,
];

function messageOf(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (value instanceof Error) {
    const cause = (value as Error & { cause?: unknown }).cause;
    return `${value.message} ${cause ? messageOf(cause) : ""}`;
  }
  if (typeof value === "object" && "message" in value) {
    return String((value as { message: unknown }).message ?? "");
  }
  return "";
}

/** Eski sürüm dosyası bulunamadı hatası mı? (sebep zinciri dahil) */
export function isStaleChunkError(error: unknown): boolean {
  const text = messageOf(error);
  return STALE_CHUNK_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Sayfayı bir kez yeniler. Yenilediyse true döner; son 30 sn içinde zaten
 * yenilendiyse (döngü riski) false döner ve hata normal akışına devam eder.
 */
export function reloadForStaleChunk(now = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  if (reloading) return true;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
    if (now - last < RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    // sessionStorage yoksa döngüye karşı korumasız yenileme yapma.
    return false;
  }
  reloading = true;
  window.location.reload();
  return true;
}

/**
 * Vite'ın önyükleme hatası (vite:preloadError) ve yakalanmamış eski dosya
 * hataları için dinleyici. Dönen fonksiyon dinleyicileri kaldırır.
 */
export function installStaleChunkReload(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onPreloadError = (event: Event) => {
    if (reloadForStaleChunk()) event.preventDefault();
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    if (isStaleChunkError(event.reason) && reloadForStaleChunk()) event.preventDefault();
  };
  const onError = (event: ErrorEvent) => {
    if (isStaleChunkError(event.error ?? event.message) && reloadForStaleChunk()) {
      event.preventDefault();
    }
  };
  window.addEventListener("vite:preloadError", onPreloadError);
  window.addEventListener("unhandledrejection", onRejection);
  window.addEventListener("error", onError);
  return () => {
    window.removeEventListener("vite:preloadError", onPreloadError);
    window.removeEventListener("unhandledrejection", onRejection);
    window.removeEventListener("error", onError);
  };
}
