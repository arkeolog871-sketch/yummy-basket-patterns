/**
 * Reklama dokununca ne olur:
 * - phone: reklamvereni arar
 * - internal_route: uygulama içi adres (eski kayıtlar; panelde yeni seçilmez)
 * - external_link: web sitesi
 * - business: listeden seçilen işletmenin sayfası (business_id)
 * - ad_page: reklamın kendi sayfası (/reklam/<id>: açıklama ve düğmeler)
 *
 * Ana sayfaya giden akış (get_active_banners) business ve ad_page'i hazır
 * yolla 'internal_route' olarak verir; eski istemciler de doğru yere gider.
 */
export const AD_ACTION_TYPES = [
  "phone",
  "internal_route",
  "external_link",
  "business",
  "ad_page",
] as const;
export type AdActionType = (typeof AD_ACTION_TYPES)[number];
export type AdTrackType = "impression" | "click";

export type Advertisement = {
  id: string;
  title: string;
  client_name: string;
  client_phone: string;
  image_url: string;
  action_type: AdActionType;
  action_value: string;
  /** "İşletmeye git" hedefi ya da reklam sayfasındaki bağlı işletme. */
  business_id: string | null;
  /** Reklam sayfası (ad_page) içeriği; boş düğme sayfada gösterilmez. */
  page_title: string;
  page_body: string;
  page_phone: string;
  page_whatsapp: string;
  page_website: string;
  display_order: number;
  is_active: boolean;
  start_date: string;
  end_date: string;
  impression_count: number;
  click_count: number;
  created_at: string;
  updated_at: string;
};

/** Mobil / public API — müşteri ve istatistik yok. */
export type PublicBanner = {
  id: string;
  title: string;
  image_url: string;
  action_type: AdActionType;
  action_value: string;
  display_order: number;
};

export const MAX_ADVERTISEMENTS = 24;
export const BANNER_AUTOPLAY_MS = 4000;
export const BANNER_IMPRESSION_MS = 1000;

export const ADVERTISEMENTS_SQL = `-- advertisements tablosu (SQL Editor'da bir kez). Token gerekmez.
-- Tam şema: supabase/migrations/20260824160000_advertisements.sql
`;

export function isMissingAdvertisementsSchema(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return (
    (msg.includes("advertisements") ||
      msg.includes("get_active_banners") ||
      msg.includes("public_banners") ||
      msg.includes("track_advertisement") ||
      msg.includes("expire_stale")) &&
    (msg.includes("does not exist") ||
      msg.includes("schema cache") ||
      msg.includes("could not find") ||
      error.code === "PGRST202" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      error.code === "42P01" ||
      error.code === "42883")
  );
}

/** Listeleme duvarı: yalnızca tablo yoksa. RPC 404 paneli kilitlemesin. */
export function isMissingAdvertisementsTable(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const msg = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  return (
    msg.includes("advertisements") &&
    (error.code === "PGRST205" ||
      error.code === "42P01" ||
      msg.includes("could not find the table") ||
      (msg.includes("relation") && msg.includes("does not exist")))
  );
}

function str(value: unknown, fallback: string, max: number): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function int(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function sanitizeActionValue(type: AdActionType, raw: string): string {
  const value = raw.trim();
  // İşletmeye git: hedef işletmenin kimliği (yol her çağrıda güncel slug'dan üretilir).
  if (type === "business") return isUuid(value) ? value.toLowerCase() : "";
  // Reklam sayfası: hedef reklamın kendisi; değer kullanılmaz.
  if (type === "ad_page") return "/";
  if (type === "phone") {
    const digits = value.replace(/[^\d+]/g, "");
    if (digits.length < 10 || digits.length > 16) return "";
    return digits.slice(0, 16);
  }
  if (type === "internal_route") {
    if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "";
    return value.slice(0, 300);
  }
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString().slice(0, 500);
  } catch {
    /* geçersiz */
  }
  return "";
}

/** Uygulamanın kendi alan adları: buraya giden "harici" bağlantı uygulama içinde açılır. */
const OWN_HOSTS = new Set([
  "uygulamamcebimde.online",
  "www.uygulamamcebimde.online",
  "silvancebimde.lovable.app",
]);

/**
 * Harici bağlantı uygulamanın kendi sayfasıysa (ör.
 * https://uygulamamcebimde.online/isletme-basvuru) uygulama içi yolu döner;
 * değilse null. YAŞANDI: panelde uygulama içi sayfa seçeneği kalkınca kendi
 * sayfasına reklam veren, bağlantıyı "harici" girmek zorunda kaldı ve sayfa
 * uygulamanın dışında, tarayıcıda açılıyordu.
 */
export function ownSitePath(raw: string, currentHost?: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();
    if (!OWN_HOSTS.has(host) && host !== currentHost?.toLowerCase()) return null;
    const path = `${url.pathname || "/"}${url.search}${url.hash}`;
    return path.startsWith("/") && !path.startsWith("//") ? path : null;
  } catch {
    return null;
  }
}

export function parseActionType(value: unknown): AdActionType {
  return AD_ACTION_TYPES.includes(value as AdActionType)
    ? (value as AdActionType)
    : "internal_route";
}

function isoDate(value: unknown, fallback: Date): string {
  if (typeof value === "string" && value) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallback.toISOString();
}

export function defaultAdDates(): { start_date: string; end_date: string } {
  const start = new Date();
  const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
  return { start_date: start.toISOString(), end_date: end.toISOString() };
}

export function parseAdvertisement(raw: unknown): Advertisement | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = str(row["id"], "", 80);
  const imageUrl = str(row["image_url"], "", 500);
  if (!id || !imageUrl) return null;
  const actionType = parseActionType(row["action_type"]);
  const dates = defaultAdDates();
  return {
    id,
    title: str(row["title"], "Reklam", 120),
    client_name: str(row["client_name"], "", 80),
    client_phone: str(row["client_phone"], "", 30),
    image_url: imageUrl,
    action_type: actionType,
    action_value: sanitizeActionValue(actionType, str(row["action_value"], "/", 500)) || "/",
    business_id: isUuid(row["business_id"] as string) ? (row["business_id"] as string) : null,
    page_title: str(row["page_title"], "", 120),
    page_body: typeof row["page_body"] === "string" ? row["page_body"].slice(0, 2000) : "",
    page_phone: str(row["page_phone"], "", 30),
    page_whatsapp: str(row["page_whatsapp"], "", 30),
    page_website: str(row["page_website"], "", 500),
    display_order: int(row["display_order"], 0, 0, 9999),
    is_active: bool(row["is_active"], true),
    start_date: isoDate(row["start_date"], new Date(dates.start_date)),
    end_date: isoDate(row["end_date"], new Date(dates.end_date)),
    impression_count: int(row["impression_count"], 0, 0, 1_000_000_000),
    click_count: int(row["click_count"], 0, 0, 1_000_000_000),
    created_at: isoDate(row["created_at"], new Date()),
    updated_at: isoDate(row["updated_at"], new Date()),
  };
}

export function parsePublicBanner(raw: unknown): PublicBanner | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = str(row["id"], "", 80);
  const imageUrl = str(row["image_url"], "", 500);
  if (!id || !imageUrl) return null;
  const actionType = parseActionType(row["action_type"]);
  return {
    id,
    title: str(row["title"], "", 120),
    image_url: imageUrl,
    action_type: actionType,
    action_value: sanitizeActionValue(actionType, str(row["action_value"], "", 500)),
    display_order: int(row["display_order"], 0, 0, 9999),
  };
}

export function isAdExpired(ad: Pick<Advertisement, "end_date">, now = Date.now()): boolean {
  return new Date(ad.end_date).getTime() <= now;
}

export function isAdScheduled(ad: Pick<Advertisement, "start_date">, now = Date.now()): boolean {
  return new Date(ad.start_date).getTime() > now;
}

export function clickThroughRate(impressions: number, clicks: number): number | null {
  if (impressions <= 0) return null;
  return Math.round((clicks / impressions) * 10000) / 100;
}

export function formatCtr(impressions: number, clicks: number): string {
  const rate = clickThroughRate(impressions, clicks);
  return rate == null ? "—" : `${rate.toFixed(2)}%`;
}

export function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
}

export function emptyAdvertisementDraft(): Omit<
  Advertisement,
  "id" | "created_at" | "updated_at" | "impression_count" | "click_count"
> {
  const dates = defaultAdDates();
  return {
    title: "",
    client_name: "",
    client_phone: "",
    image_url: "",
    action_type: "business",
    action_value: "",
    business_id: null,
    page_title: "",
    page_body: "",
    page_phone: "",
    page_whatsapp: "",
    page_website: "",
    display_order: 0,
    is_active: true,
    start_date: dates.start_date,
    end_date: dates.end_date,
  };
}

export async function postFounderBanner(
  form: FormData,
  accessToken?: string | null,
): Promise<{
  url: string;
  publicUrl: string;
  path: string;
  id: string | null;
}> {
  const response = await fetch("/api/v1/banners", {
    method: "POST",
    headers: {
      accept: "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: form,
  });
  const body: unknown = await response.json().catch(() => null);
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (!response.ok) {
    const message = typeof record["error"] === "string" ? record["error"] : "Reklam kaydedilemedi";
    throw new Error(message);
  }
  const url = typeof record["url"] === "string" ? record["url"] : "";
  const publicUrl = typeof record["publicUrl"] === "string" ? record["publicUrl"] : url;
  const path = typeof record["path"] === "string" ? record["path"] : "";
  const id = typeof record["id"] === "string" ? record["id"] : null;
  if (!url && !publicUrl) throw new Error("Yüklenen medya adresi alınamadı");
  return { url: url || publicUrl, publicUrl: publicUrl || url, path, id };
}

export async function fetchPublicBanners(): Promise<PublicBanner[]> {
  try {
    const response = await fetch("/api/v1/banners", { headers: { accept: "application/json" } });
    if (!response.ok) return [];
    const body: unknown = await response.json();
    const list = Array.isArray(body)
      ? body
      : body && typeof body === "object" && Array.isArray((body as { data?: unknown })["data"])
        ? ((body as { data: unknown[] })["data"] as unknown[])
        : [];
    return list.map(parsePublicBanner).filter((item): item is PublicBanner => item != null);
  } catch {
    return [];
  }
}

export function trackBanner(id: string, type: AdTrackType): void {
  if (typeof fetch === "undefined" || !id) return;
  const url = `/api/v1/banners/${encodeURIComponent(id)}/track`;
  const payload = JSON.stringify({ type });
  // Sayaç yalnız giriş yapmış hesaplardan ilerler: oturum anahtarı başlıkta
  // gider (sendBeacon başlık taşıyamaz), oturum yoksa istek hiç atılmaz.
  void import("@/integrations/supabase/client")
    .then(({ supabase }) => supabase.auth.getSession())
    .then(({ data }) => {
      const token = data.session?.access_token;
      if (!token) return undefined;
      return fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
        body: payload,
        keepalive: true,
      });
    })
    .catch(() => undefined);
}

/**
 * Başlık alanı zorunlu olduğu için altyazı istemeyen reklamlara "." gibi
 * yer tutucular giriliyordu ve bu işaret görselin üzerine basılıyordu.
 * Okunur bir harf/rakam içermeyen başlık, başlık sayılmaz.
 */
export function readableBannerTitle(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const text = raw.trim();
  if (!text) return "";
  return /\p{L}|\p{N}/u.test(text) ? text : "";
}
