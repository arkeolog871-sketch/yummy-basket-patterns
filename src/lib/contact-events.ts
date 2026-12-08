/**
 * İşletmeye yönlendirme kayıtları: platformdan işletmeye giden WhatsApp
 * siparişleri, "Ara" ve "WhatsApp'tan yaz" dokunuşları.
 *
 * WhatsApp doğrudan siparişte sipariş uygulamada oluşmuyor; kurucu yine de
 * platformun işletmelere ne kadar iş getirdiğini görmek istiyor. Kayıt yalnız
 * dokunuşu tutar: mesajın gerçekten gönderilip gönderilmediğini veya aramanın
 * açılıp açılmadığını platform bilemez (WhatsApp ve telefon uygulamada değil).
 * Kişisel veri saklanmaz: müşterinin kimliği, adresi, telefonu ve notu
 * kayda girmez; yalnız işletme, ürünler ve zaman.
 */

export const CONTACT_EVENT_KINDS = ["whatsapp_order", "call", "whatsapp_chat"] as const;
export type ContactEventKind = (typeof CONTACT_EVENT_KINDS)[number];

export const CONTACT_EVENT_SOURCES = [
  "checkout",
  "business_page",
  "order_page",
  "ad_page",
  "confirmation",
] as const;
export type ContactEventSource = (typeof CONTACT_EVENT_SOURCES)[number];

export const CONTACT_EVENT_KIND_LABELS: Record<ContactEventKind, string> = {
  whatsapp_order: "WhatsApp siparişi",
  call: "Arama",
  whatsapp_chat: "WhatsApp'tan yazma",
};

export const CONTACT_EVENT_SOURCE_LABELS: Record<ContactEventSource, string> = {
  checkout: "Ödeme sayfası",
  business_page: "İşletme sayfası",
  order_page: "Sipariş sayfası",
  ad_page: "Reklam sayfası",
  confirmation: "Onay ekranı",
};

export const CONTACT_REPORT_DAYS = [1, 7, 30, 90] as const;
export type ContactReportDays = (typeof CONTACT_REPORT_DAYS)[number];

/** Sayılacak dokunuşlar arasında beklenen en kısa süre (aynı cihaz, aynı işletme). */
export const CONTACT_EVENT_DEDUPE_MS: Record<ContactEventKind, number> = {
  whatsapp_order: 60_000,
  call: 2 * 60_000,
  whatsapp_chat: 2 * 60_000,
};

export type ContactEventItem = { name: string; quantity: number; price: number };

export type ContactEventRow = {
  id: string;
  restaurant_id: string;
  kind: string;
  source: string;
  items: unknown;
  item_count: number | null;
  items_total: number | string | null;
  created_at: string;
  restaurants?: { name: string | null } | null;
};

export type ContactBusinessSummary = {
  restaurantId: string;
  name: string;
  whatsappOrders: number;
  calls: number;
  whatsappChats: number;
  ordersTotal: number;
  total: number;
};

export type ContactOrderEntry = {
  id: string;
  restaurantId: string;
  businessName: string;
  createdAt: string;
  items: ContactEventItem[];
  itemCount: number;
  itemsTotal: number;
};

export type ContactReport = {
  days: number;
  totals: {
    whatsappOrders: number;
    calls: number;
    whatsappChats: number;
    ordersTotal: number;
  };
  businesses: ContactBusinessSummary[];
  recentOrders: ContactOrderEntry[];
  /** Kayıt sayısı sınırına ulaşıldı; eski kayıtlar sayılmamış olabilir. */
  truncated: boolean;
};

function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function parseContactItems(value: unknown): ContactEventItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const name = typeof item["name"] === "string" ? item["name"] : "";
    if (!name) return [];
    return [{ name, quantity: toNumber(item["quantity"]), price: toNumber(item["price"]) }];
  });
}

/** Sunucunun kaydettiği ürünleri fiyat listesinden kurar (istemci fiyatına güvenilmez). */
export function buildContactOrderItems(
  requested: { menuItemId: string; quantity: number }[],
  catalog: { id: string; name: string; price: number | string }[],
): { items: ContactEventItem[]; itemCount: number; itemsTotal: number } {
  const byId = new Map(catalog.map((row) => [row.id, row]));
  const items: ContactEventItem[] = [];
  for (const line of requested) {
    const row = byId.get(line.menuItemId);
    if (!row) continue;
    const quantity = Math.min(20, Math.max(1, Math.floor(line.quantity)));
    items.push({ name: row.name, quantity, price: toNumber(row.price) });
  }
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const itemsTotal =
    Math.round(items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;
  return { items, itemCount, itemsTotal };
}

export function summarizeContactEvents(
  rows: ContactEventRow[],
  days: number,
  truncated = false,
): ContactReport {
  const businesses = new Map<string, ContactBusinessSummary>();
  const recentOrders: ContactOrderEntry[] = [];
  const totals = { whatsappOrders: 0, calls: 0, whatsappChats: 0, ordersTotal: 0 };

  for (const row of rows) {
    const name = row.restaurants?.name?.trim() || "Silinmiş işletme";
    let business = businesses.get(row.restaurant_id);
    if (!business) {
      business = {
        restaurantId: row.restaurant_id,
        name,
        whatsappOrders: 0,
        calls: 0,
        whatsappChats: 0,
        ordersTotal: 0,
        total: 0,
      };
      businesses.set(row.restaurant_id, business);
    }
    if (row.kind === "whatsapp_order") {
      const amount = toNumber(row.items_total);
      business.whatsappOrders += 1;
      business.ordersTotal += amount;
      totals.whatsappOrders += 1;
      totals.ordersTotal += amount;
      recentOrders.push({
        id: row.id,
        restaurantId: row.restaurant_id,
        businessName: name,
        createdAt: row.created_at,
        items: parseContactItems(row.items),
        itemCount: toNumber(row.item_count),
        itemsTotal: amount,
      });
    } else if (row.kind === "call") {
      business.calls += 1;
      totals.calls += 1;
    } else if (row.kind === "whatsapp_chat") {
      business.whatsappChats += 1;
      totals.whatsappChats += 1;
    } else {
      continue;
    }
    business.total += 1;
  }

  totals.ordersTotal = Math.round(totals.ordersTotal * 100) / 100;
  recentOrders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    days,
    totals,
    businesses: [...businesses.values()]
      .map((b) => ({ ...b, ordersTotal: Math.round(b.ordersTotal * 100) / 100 }))
      .sort((a, b) => b.whatsappOrders - a.whatsappOrders || b.total - a.total),
    recentOrders: recentOrders.slice(0, 50),
    truncated,
  };
}

/** Tablo henüz kurulmamışsa (göç uygulanmadı) kayıt sessizce atlanır. */
export function isMissingContactEventsTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /contact_events/.test(error.message ?? "")
  );
}
