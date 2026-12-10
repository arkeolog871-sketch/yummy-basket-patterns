/**
 * İşletmeye yönlendirme kayıtları: platformdan işletmeye giden WhatsApp
 * siparişleri, "Ara" ve "WhatsApp'tan yaz" dokunuşları.
 *
 * WhatsApp doğrudan siparişte sipariş uygulamada oluşmuyor; kurucu yine de
 * platformun işletmelere ne kadar iş getirdiğini görmek istiyor. Kayıt yalnız
 * dokunuşu tutar: mesajın gerçekten gönderilip gönderilmediğini veya aramanın
 * açılıp açılmadığını platform bilemez (WhatsApp ve telefon uygulamada değil).
 * Giriş yapmış müşterinin hesabı kayda girer (kurucu kimin ne yaptığını görür;
 * gizlilik politikası ve KVKK metni sürüm 6). Teslimat adresi, not ve mesaj
 * içeriği kayda girmez. Kayıtlar işletmelerle paylaşılmaz.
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
  user_id?: string | null;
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
  /** Farklı (giriş yapmış) müşteri sayısı. */
  customers: number;
};

export type ContactPerson = { name: string | null; phone: string | null; email: string | null };

export type ContactCustomer = ContactPerson & { userId: string };

export type ContactCustomerSummary = ContactCustomer & {
  whatsappOrders: number;
  calls: number;
  whatsappChats: number;
  ordersTotal: number;
  total: number;
  /** Kaç farklı işletmeyle temas etti. */
  businesses: number;
  lastAt: string;
};

export type ContactActivityEntry = {
  id: string;
  kind: ContactEventKind;
  source: string;
  restaurantId: string;
  businessName: string;
  createdAt: string;
  customer: ContactCustomer | null;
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
    /** Farklı (giriş yapmış) müşteri sayısı. */
    customers: number;
    /** Hesabı bilinmeyen dokunuşlar (girişsiz veya eski kayıt). */
    anonymous: number;
    /** Her düğmeye basan farklı (giriş yapmış) kişi sayısı. */
    whatsappOrderPeople: number;
    callPeople: number;
    whatsappChatPeople: number;
  };
  businesses: ContactBusinessSummary[];
  customers: ContactCustomerSummary[];
  /** Son hareketler (tüm türler, en yeni üstte). */
  activity: ContactActivityEntry[];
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

const round2 = (n: number) => Math.round(n * 100) / 100;

export function summarizeContactEvents(
  rows: ContactEventRow[],
  days: number,
  truncated = false,
  people: ReadonlyMap<string, ContactPerson> = new Map(),
): ContactReport {
  const businesses = new Map<string, ContactBusinessSummary & { ids: Set<string> }>();
  const customers = new Map<string, ContactCustomerSummary & { ids: Set<string> }>();
  const activity: ContactActivityEntry[] = [];
  const totals = {
    whatsappOrders: 0,
    calls: 0,
    whatsappChats: 0,
    ordersTotal: 0,
    customers: 0,
    anonymous: 0,
    whatsappOrderPeople: 0,
    callPeople: 0,
    whatsappChatPeople: 0,
  };
  const peopleByKind: Record<ContactEventKind, Set<string>> = {
    whatsapp_order: new Set(),
    call: new Set(),
    whatsapp_chat: new Set(),
  };

  for (const row of rows) {
    if (!(CONTACT_EVENT_KINDS as readonly string[]).includes(row.kind)) continue;
    const kind = row.kind as ContactEventKind;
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
        customers: 0,
        ids: new Set(),
      };
      businesses.set(row.restaurant_id, business);
    }

    const userId = row.user_id ?? null;
    if (userId) peopleByKind[kind].add(userId);
    let customer: (ContactCustomerSummary & { ids: Set<string> }) | null = null;
    if (userId) {
      business.ids.add(userId);
      customer = customers.get(userId) ?? null;
      if (!customer) {
        const person = people.get(userId);
        customer = {
          userId,
          name: person?.name ?? null,
          phone: person?.phone ?? null,
          email: person?.email ?? null,
          whatsappOrders: 0,
          calls: 0,
          whatsappChats: 0,
          ordersTotal: 0,
          total: 0,
          businesses: 0,
          lastAt: row.created_at,
          ids: new Set(),
        };
        customers.set(userId, customer);
      }
      customer.ids.add(row.restaurant_id);
      customer.total += 1;
      if (row.created_at > customer.lastAt) customer.lastAt = row.created_at;
    } else {
      totals.anonymous += 1;
    }

    const amount = kind === "whatsapp_order" ? toNumber(row.items_total) : 0;
    if (kind === "whatsapp_order") {
      business.whatsappOrders += 1;
      business.ordersTotal += amount;
      totals.whatsappOrders += 1;
      totals.ordersTotal += amount;
      if (customer) {
        customer.whatsappOrders += 1;
        customer.ordersTotal += amount;
      }
    } else if (kind === "call") {
      business.calls += 1;
      totals.calls += 1;
      if (customer) customer.calls += 1;
    } else {
      business.whatsappChats += 1;
      totals.whatsappChats += 1;
      if (customer) customer.whatsappChats += 1;
    }
    business.total += 1;

    activity.push({
      id: row.id,
      kind,
      source: row.source,
      restaurantId: row.restaurant_id,
      businessName: name,
      createdAt: row.created_at,
      customer: customer
        ? {
            userId: customer.userId,
            name: customer.name,
            phone: customer.phone,
            email: customer.email,
          }
        : null,
      items: kind === "whatsapp_order" ? parseContactItems(row.items) : [],
      itemCount: kind === "whatsapp_order" ? toNumber(row.item_count) : 0,
      itemsTotal: amount,
    });
  }

  totals.customers = customers.size;
  totals.whatsappOrderPeople = peopleByKind.whatsapp_order.size;
  totals.callPeople = peopleByKind.call.size;
  totals.whatsappChatPeople = peopleByKind.whatsapp_chat.size;
  totals.ordersTotal = round2(totals.ordersTotal);
  activity.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    days,
    totals,
    businesses: [...businesses.values()]
      .map(({ ids, ...b }) => ({ ...b, customers: ids.size, ordersTotal: round2(b.ordersTotal) }))
      .sort((a, b) => b.whatsappOrders - a.whatsappOrders || b.total - a.total),
    customers: [...customers.values()]
      .map(({ ids, ...c }) => ({ ...c, businesses: ids.size, ordersTotal: round2(c.ordersTotal) }))
      .sort((a, b) => b.whatsappOrders - a.whatsappOrders || b.total - a.total)
      .slice(0, 200),
    activity: activity.slice(0, 200),
    truncated,
  };
}

/** Panelde müşteriyi tanıtan kısa ad: ad, yoksa e-posta, yoksa telefon. */
export function contactCustomerLabel(customer: ContactPerson | null): string {
  if (!customer) return "Girişsiz";
  return (
    customer.name?.trim() || customer.email?.trim() || customer.phone?.trim() || "Adsız müşteri"
  );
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

export type ContactPressCount = { presses: number; people: number };
export type ContactPressPeriod = {
  calls: ContactPressCount;
  whatsappChats: ContactPressCount;
  whatsappOrders: ContactPressCount;
};

/**
 * Kurucu "Bugün" ekranı için hafif özet: Arama ve WhatsApp düğmelerine kaç
 * kez ve kaç farklı kişi bastı. "Bugün" Türkiye saatine göre gece yarısından
 * başlar. Hesabı bilinmeyen dokunuş basış sayılır, kişi sayılmaz.
 */
export function countContactPresses(
  rows: { kind: string; user_id: string | null; created_at: string }[],
  now: Date = new Date(),
): { today: ContactPressPeriod; week: ContactPressPeriod } {
  const turkeyOffsetMs = 3 * 60 * 60_000;
  const local = new Date(now.getTime() + turkeyOffsetMs);
  const todayStart =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - turkeyOffsetMs;
  const weekStart = now.getTime() - 7 * 24 * 60 * 60_000;
  const keys: Record<ContactEventKind, keyof ContactPressPeriod> = {
    call: "calls",
    whatsapp_chat: "whatsappChats",
    whatsapp_order: "whatsappOrders",
  };
  const empty = () => ({ presses: 0, people: new Set<string>() });
  const make = () => ({ calls: empty(), whatsappChats: empty(), whatsappOrders: empty() });
  const today = make();
  const week = make();
  for (const row of rows) {
    if (!(CONTACT_EVENT_KINDS as readonly string[]).includes(row.kind)) continue;
    const key = keys[row.kind as ContactEventKind];
    const at = Date.parse(row.created_at);
    if (Number.isNaN(at) || at < weekStart) continue;
    const targets = at >= todayStart ? [week, today] : [week];
    for (const period of targets) {
      period[key].presses += 1;
      if (row.user_id) period[key].people.add(row.user_id);
    }
  }
  const done = (period: ReturnType<typeof make>): ContactPressPeriod => ({
    calls: { presses: period.calls.presses, people: period.calls.people.size },
    whatsappChats: {
      presses: period.whatsappChats.presses,
      people: period.whatsappChats.people.size,
    },
    whatsappOrders: {
      presses: period.whatsappOrders.presses,
      people: period.whatsappOrders.people.size,
    },
  });
  return { today: done(today), week: done(week) };
}

/**
 * Sayaç başlangıcı (11 Aralık 2026, 01:00 Türkiye saati; sahibin kararı):
 * önceki kayıtlarda kurucunun denemeleri olduğu için raporlar ve "Bugün"
 * sayaçları bu andan sonrasını sayar. Eski kayıtlar silinmedi, yalnız
 * sayılmıyor. Yeniden sıfırlamak için bu değeri ileri alın.
 */
export const CONTACT_COUNT_START = "2026-12-10T22:00:00.000Z";

/** Dönemin başlangıcı: `days` gün öncesi, ama sayaç başlangıcından eski değil. */
export function contactCountSince(days: number, now: Date = new Date()): string {
  const periodStart = new Date(now.getTime() - days * 24 * 60 * 60_000).toISOString();
  return periodStart > CONTACT_COUNT_START ? periodStart : CONTACT_COUNT_START;
}
