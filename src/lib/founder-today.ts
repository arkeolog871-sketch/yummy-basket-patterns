/**
 * Sayfa yöneticisi panelinin "Bugün" ekranı için ortak yardımcılar.
 */

/** İstanbul saatine göre günün başı (Türkiye 2016'dan beri sabit UTC+3). */
export function istanbulDayStart(now: Date): Date {
  const offsetMs = 3 * 60 * 60 * 1000;
  const shifted = new Date(now.getTime() + offsetMs);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - offsetMs);
}

export type FounderQueue = { applications: number; deletions: number; errors: number };

/**
 * Bölüm menüsündeki rozetler: yalnız sahibin harekete geçmesi gereken,
 * sıfırlanabilen işler. Bildirim alamayan işletme sayısı rozete girmez:
 * sahibin elinde değil, hep dolu kalıp rozeti anlamsızlaştırırdı.
 */
export function founderSectionBadges(queue: FounderQueue | undefined) {
  if (!queue) return {};
  return {
    bugun: queue.applications + queue.deletions + queue.errors,
    isletmeler: queue.applications,
    kullanicilar: queue.deletions,
  };
}

/** Bölge yöneticisinin rozetleri: yalnız kendi bölgesinin bekleyen başvuruları. */
export function regionSectionBadges(queue: { applications: number } | undefined) {
  if (!queue) return {};
  return { bugun: queue.applications, isletmeler: queue.applications };
}
