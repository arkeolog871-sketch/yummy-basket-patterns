import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Uygulama açılışını hızlandırmak için seçili sorguların son sonucunu
 * telefonda (localStorage) saklar.
 *
 * Neden: giriş yapmış kullanıcıda ana sayfa, uygulama dosyaları indikten sonra
 * yetki (access-context) ve profil (my-profile-gate) sorgularını bekliyor,
 * ardından işletme listesini çekiyordu; her açılışta birkaç yüz milisaniyelik
 * birkaç tur. Saklanan sonuç bağlanmadan hemen sonra önbelleğe yazılır, sayfa
 * beklemeden çizilir; sorgular arka planda yine sunucudan tazelenir (sonuç
 * değiştiyse ekran güncellenir, örn. profil eksikse tamamlama formu çıkar).
 *
 * - Yalnız aşağıdaki listedeki sorgular saklanır; kurucu paneli verisi,
 *   sipariş ve başka kişilerin bilgisi saklanmaz.
 * - Kullanıcıya özel sorguların anahtarında kullanıcı kimliği var; başka hesap
 *   giriş yapınca eşleşmez. Çıkışta kullanıcıya özel kayıtlar silinir.
 * - Önbelleğe yazma SAYFA bağlandıktan sonra yapılır (kök düzen yetmez; sayfa
 *   ayrı turda bağlanır, bkz. route-hydration.ts). Sunucu HTML'iyle istemcinin
 *   ilk çizimi aynı kalsın, React #418 olmasın.
 */

const STORAGE_KEY = "silvan.query-cache.v1";
const MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const MAX_BYTES = 1_500_000;

/** Saklanan sorgu anahtarlarının ilk parçası. */
export const PERSISTED_QUERY_ROOTS: ReadonlySet<string> = new Set([
  // Herkese açık, nadiren değişen
  "site-settings",
  "app-categories",
  "service-areas",
  "business-category-catalog",
  "home-businesses",
  "categories",
  // İşletme sayfası (menü dahil): tekrar açılışta anında
  "restaurant",
  // Kullanıcının kendi hesabı (anahtarda kullanıcı kimliği var)
  "access-context",
  "my-profile-gate",
  "my-roles",
]);

/** Çıkışta silinecek, kullanıcıya özel sorgular. */
const USER_SCOPED_ROOTS: ReadonlySet<string> = new Set([
  "access-context",
  "my-profile-gate",
  "my-roles",
]);

type StoredEntry = { key: QueryKey; data: unknown; updatedAt: number };

export function isPersistedQueryKey(key: QueryKey): boolean {
  const root = key[0];
  if (typeof root !== "string" || !PERSISTED_QUERY_ROOTS.has(root)) return false;
  // Oturumsuz ("anon") kullanıcıya özel sonuç saklanmaz.
  if (USER_SCOPED_ROOTS.has(root) && (key[1] === "anon" || key[1] == null)) return false;
  return true;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readPersistedQueries(now = Date.now(), store = storage()): StoredEntry[] {
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredEntry =>
        Boolean(entry) &&
        Array.isArray((entry as StoredEntry).key) &&
        typeof (entry as StoredEntry).updatedAt === "number" &&
        now - (entry as StoredEntry).updatedAt < MAX_AGE_MS &&
        isPersistedQueryKey((entry as StoredEntry).key),
    );
  } catch {
    return [];
  }
}

export function writePersistedQueries(entries: StoredEntry[], store = storage()): void {
  if (!store) return;
  try {
    // En yeniler önce; sınırı aşarsa eskiler düşer.
    const sorted = [...entries].sort((a, b) => b.updatedAt - a.updatedAt);
    let payload = JSON.stringify(sorted);
    while (payload.length > MAX_BYTES && sorted.length > 0) {
      sorted.pop();
      payload = JSON.stringify(sorted);
    }
    store.setItem(STORAGE_KEY, payload);
  } catch {
    /* depolama dolu ya da kapalı: hız kazancı yok ama uygulama çalışır */
  }
}

/** Çıkışta kullanıcıya özel kayıtları siler. */
export function clearUserScopedQueries(store = storage()): void {
  const remaining = readPersistedQueries(Date.now(), store).filter(
    (entry) => !USER_SCOPED_ROOTS.has(String(entry.key[0])),
  );
  writePersistedQueries(remaining, store);
}

/**
 * Saklanan sonuçları önbelleğe yazar ve sonraki başarılı sonuçları saklar.
 * Bağlandıktan sonra bir kez çağrılır; dönen fonksiyon aboneliği bırakır.
 */
export function installQueryPersistence(queryClient: QueryClient): () => void {
  for (const entry of readPersistedQueries()) {
    // Sunucudan (ör. sayfa yükleyicisinden) zaten sonuç geldiyse onu ezme.
    if (queryClient.getQueryState(entry.key)?.status === "success") continue;
    queryClient.setQueryData(entry.key, entry.data, { updatedAt: entry.updatedAt });
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    const entries: StoredEntry[] = [];
    for (const query of queryClient.getQueryCache().getAll()) {
      if (query.state.status !== "success" || query.state.data === undefined) continue;
      if (!isPersistedQueryKey(query.queryKey)) continue;
      entries.push({
        key: query.queryKey,
        data: query.state.data,
        updatedAt: query.state.dataUpdatedAt,
      });
    }
    writePersistedQueries(entries);
  };

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (!isPersistedQueryKey(event.query.queryKey)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 500);
  });

  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}
