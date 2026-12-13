/**
 * Yetkili bildirimleri: kimin, hangi olayda bildirim alacağının saf kuralları.
 *
 * Sahibin kararı (13 Aralık 2026): telefon bildirimi YALNIZ yetkililere
 * (kurucu ve aktif bölge sayfa yöneticileri) ve YALNIZ iki olay için:
 * yeni işletme başvurusu ve yeni hesap silme talebi. Müşteri ve işletme
 * hesapları hiçbir zaman bildirim almaz; sunucu her gönderimde alıcıları
 * yeniden yetkiye göre süzer (staff-push.server.ts).
 */

export type StaffPushEvent = "new_application" | "deletion_request" | "test";

export const STAFF_PUSH_URLS = {
  applications: "/kurucu?bolum=isletmeler&sekme=basvurular",
  deletionRequests: "/kurucu?bolum=kullanicilar&sekme=silme-talepleri",
  settings: "/kurucu?bolum=ayarlar&sekme=bildirimler",
} as const;

export type PageManagerRow = { user_id: string; city: string; district: string };

function normalizeRegion(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("tr");
}

/**
 * Yeni başvurunun alıcıları: bütün kurucular ve başvurunun il/ilçesine yetkili
 * bölge yöneticileri. Bölge yöneticisi başka bölgenin başvurusunu panelde
 * göremediği için bildirimini de almaz.
 */
export function applicationRecipients(
  founderIds: string[],
  pageManagers: PageManagerRow[],
  city: string | null | undefined,
  district: string | null | undefined,
): string[] {
  const targetCity = normalizeRegion(city);
  const targetDistrict = normalizeRegion(district);
  const managers =
    targetCity && targetDistrict
      ? pageManagers
          .filter(
            (row) =>
              normalizeRegion(row.city) === targetCity &&
              normalizeRegion(row.district) === targetDistrict,
          )
          .map((row) => row.user_id)
      : [];
  return [...new Set([...founderIds, ...managers])];
}

/** Bildirim metinleri: kilit ekranında görünür, kişisel veri (e-posta, telefon) içermez. */
export function staffPushMessage(
  event: StaffPushEvent,
  detail: { businessName?: string; district?: string | null } = {},
): { title: string; body: string; url: string } {
  if (event === "new_application") {
    const place = detail.district ? ` (${detail.district})` : "";
    return {
      title: "Yeni işletme başvurusu",
      body: `${detail.businessName ?? "Bir işletme"}${place} başvuru gönderdi. İncelemek için dokunun.`,
      url: STAFF_PUSH_URLS.applications,
    };
  }
  if (event === "deletion_request") {
    return {
      title: "Yeni hesap silme talebi",
      body: "Bir kullanıcı hesabının silinmesini istedi. İncelemek için dokunun.",
      url: STAFF_PUSH_URLS.deletionRequests,
    };
  }
  return {
    title: "Deneme bildirimi",
    body: "Bildirimler bu cihazda çalışıyor. Yeni başvuru ve silme taleplerinde haber vereceğiz.",
    url: STAFF_PUSH_URLS.settings,
  };
}
