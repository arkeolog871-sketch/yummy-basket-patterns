/**
 * "Sayfanın tamamı bağlandı" işareti.
 *
 * Sayfa bileşenleri React'te ayrı bir bekleme sınırının içinde; kök düzen
 * bağlandıktan SONRA, ayrı bir turda bağlanırlar. Kök düzenin etkisinde
 * tarayıcıya özgü veriyi (ör. telefonda saklanan son liste) önbelleğe yazmak,
 * sayfa henüz bağlanmamışken sunucunun bastığından farklı içerik üretir:
 * React #418 (ölçüldü, canlı: ana sayfa herkese açıldıktan sonra her tekrar
 * açılışta). Bu yüzden öyle işler en alttaki sayfa bağlanana kadar bekler.
 */
let hydrated = false;
const waiters = new Set<() => void>();

/** En alttaki sayfa bileşeni bağlandığında çağrılır (RouteHydratedMarker). */
export function markRouteTreeHydrated(): void {
  if (hydrated) return;
  hydrated = true;
  for (const waiter of waiters) waiter();
  waiters.clear();
}

/**
 * Sayfa bağlanınca `callback`'i bir kez çalıştırır. İşaret hiç gelmezse (sayfa
 * yerine hata ekranı çizildiyse) `fallbackMs` sonra yine çalışır. Dönen
 * fonksiyon beklemeyi iptal eder.
 */
export function whenRouteTreeHydrated(callback: () => void, fallbackMs = 8000): () => void {
  if (hydrated) {
    callback();
    return () => {};
  }
  let settled = false;
  const run = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    waiters.delete(run);
    callback();
  };
  const timer = setTimeout(run, fallbackMs);
  waiters.add(run);
  return () => {
    settled = true;
    clearTimeout(timer);
    waiters.delete(run);
  };
}

/** Yalnız testler için. */
export function resetRouteTreeHydratedForTests(): void {
  hydrated = false;
  waiters.clear();
}
