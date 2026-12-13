/**
 * Telefon uygulamasının bildirim jetonu (yalnız yetkili bildirimleri için).
 *
 * - iOS: SilvanPush eklentisi (SilvanPushPlugin.swift) izni ister ve FCM
 *   jetonunu verir.
 * - Android: uygulama kabuğu jetonu sayfa açılır açılmaz
 *   `window.__onFcmToken(token)` ile bildirir; belge başındaki karşılayıcı
 *   (`fcmTokenCatcherInlineScript`) onu bellekte tutar.
 *
 * Jeton yalnız cihazda bekler; sunucuya yalnız panel kullanıcısı
 * "Bu telefonda bildirimleri aç" dediğinde gider (registerStaffDevice).
 * Müşterinin jetonu hiçbir yere gönderilmez.
 */

declare global {
  interface Window {
    __onFcmToken?: (token: string) => void;
    __fcmTokenPending?: string | null;
  }
}

/** Belge başında, React'ten önce çalışır: Android'in erken gönderdiği jetonu tutar. */
export function fcmTokenCatcherInlineScript(): string {
  return "window.__fcmTokenPending=window.__fcmTokenPending||null;window.__onFcmToken=function(t){if(t)window.__fcmTokenPending=t;};";
}

const PLUGIN_NAME = "SilvanPush";
const TOKEN_METHOD = "getFcmToken";
const PERMISSION_METHOD = "requestNotificationPermission";

type CapacitorGlobal = {
  getPlatform?: () => string;
  isNativePlatform?: () => boolean;
  PluginHeaders?: { name: string; methods?: { name: string }[] }[];
  nativePromise?: <T>(pluginName: string, methodName: string, options?: unknown) => Promise<T>;
};

function capacitorGlobal(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor ?? null;
}

/** iOS uygulamasında ve bu sürümde SilvanPush eklentisi var mı? */
export function hasIosPushPlugin(): boolean {
  const cap = capacitorGlobal();
  if (!cap?.isNativePlatform?.() || cap.getPlatform?.() !== "ios") return false;
  const header = cap.PluginHeaders?.find((entry) => entry.name === PLUGIN_NAME);
  return Boolean(header?.methods?.some((entry) => entry.name === TOKEN_METHOD));
}

/** Android uygulamasının bildirdiği jeton (yoksa null). */
export function androidPendingToken(): string | null {
  if (typeof window === "undefined") return null;
  const token = window.__fcmTokenPending;
  return typeof token === "string" && token.length >= 20 ? token : null;
}

/** Bu ortamda telefon bildirimi kurulabilir mi? */
export function nativePushAvailable(): boolean {
  return hasIosPushPlugin() || androidPendingToken() !== null;
}

async function iosToken(timeoutMs: number): Promise<string | null> {
  const cap = capacitorGlobal();
  if (!hasIosPushPlugin() || !cap?.nativePromise) return null;
  try {
    const result = await Promise.race([
      cap.nativePromise<{ token?: string }>(PLUGIN_NAME, TOKEN_METHOD, {}),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("zaman")), timeoutMs)),
    ]);
    return result?.token || null;
  } catch {
    return null;
  }
}

/**
 * İzni ister (iOS) ve jetonu döndürür. iOS'ta jeton Apple kaydı tamamlanınca
 * gelir (ağ gecikmesi), bu yüzden kısa aralıklarla `maxWaitMs` boyunca denenir.
 */
export async function obtainNativePushToken(maxWaitMs = 30_000): Promise<{
  token: string | null;
  denied: boolean;
}> {
  const android = androidPendingToken();
  if (android) return { token: android, denied: false };

  const cap = capacitorGlobal();
  if (!hasIosPushPlugin() || !cap?.nativePromise) return { token: null, denied: false };

  try {
    const permission = await cap.nativePromise<{ granted?: boolean }>(
      PLUGIN_NAME,
      PERMISSION_METHOD,
      {},
    );
    if (!permission?.granted) return { token: null, denied: true };
  } catch {
    return { token: null, denied: false };
  }

  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    const token = await iosToken(10_000);
    if (token) return { token, denied: false };
    if (Date.now() >= deadline) return { token: null, denied: false };
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

const DEVICE_ID_KEY = "silvan.device.v1";

/** Kurulum başına sabit kimlik: jeton yenilenince aynı cihazın eski kaydı silinir. */
export function readOrCreateDeviceId(): string | null {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return null;
  }
}
