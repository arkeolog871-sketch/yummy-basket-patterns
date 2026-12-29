/**
 * Giriş yapmamış ziyaretçinin dokunduğu ürün ve seçtiği beden.
 *
 * Sepet giriş ister (sahibin kararı); seçim giriş boyunca burada bekler ve
 * işletme sayfasına dönünce sepete eklenir. Yalnız ürün kimliği ve beden
 * saklanır: fiyat, stok ve çalışma saati ekleme anında güncel veriden okunur.
 *
 * localStorage: Google/Apple girişi sayfayı yeniden yüklüyor, Android'de ayrı
 * sekmeye geçiyor. Süre sınırı, yarım bırakılan bir seçimin günler sonra
 * sepete düşmesini engeller.
 */
export const PENDING_CART_ITEM_KEY = "supercep.pending-cart-item.v1";
export const PENDING_CART_ITEM_TTL_MS = 30 * 60_000;

export type PendingCartItem = { slug: string; menuItemId: string; size: string | null };

export function rememberPendingCartItem(item: PendingCartItem, now = Date.now()): void {
  try {
    window.localStorage.setItem(PENDING_CART_ITEM_KEY, JSON.stringify({ ...item, savedAt: now }));
  } catch {
    /* gizli sekme */
  }
}

/** Bu işletme için bekleyen seçimi bir kez verir ve siler; ikinci çağrı null döner. */
export function takePendingCartItem(slug: string, now = Date.now()): PendingCartItem | null {
  try {
    const raw = window.localStorage.getItem(PENDING_CART_ITEM_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown> | null;
    const savedAt = Number(value?.["savedAt"]);
    const menuItemId = value?.["menuItemId"];
    const size = value?.["size"];
    const fresh = now - savedAt >= 0 && now - savedAt <= PENDING_CART_ITEM_TTL_MS;
    // Başka işletmenin geçerli seçimi kendi sayfası açılana kadar bekler.
    if (fresh && value?.["slug"] !== slug) return null;
    window.localStorage.removeItem(PENDING_CART_ITEM_KEY);
    if (!fresh || typeof menuItemId !== "string") return null;
    return { slug, menuItemId, size: typeof size === "string" ? size : null };
  } catch {
    return null;
  }
}
