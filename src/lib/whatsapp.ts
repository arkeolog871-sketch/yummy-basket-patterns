/**
 * WhatsApp Cloud API: tarayıcı ve sunucuda ortak, yan etkisiz yardımcılar.
 *
 * Mesajlar 0850 885 43 98 numarasından gider (Meta "Silvan Cebimde" hesabı).
 * Sistem ilk mesajı yalnız Meta'nın onayladığı şablonlarla başlatabilir;
 * şablon adları ve metinleri WhatsApp Yöneticisi'nde girilenlerle birebir
 * aynı olmalı. Serbest metin yalnız müşteri son 24 saatte yazdıysa gider.
 */

import { normalizePhone } from "./phone";

export const WHATSAPP_GRAPH_VERSION = "v25.0";

/**
 * 0850 hattı WhatsApp'ta pasif (8 Aralık 2026, sahibin kararı). Sipariş
 * müşterinin kendi WhatsApp'ından işletmenin numarasına gidiyor; platform
 * hesabından işletmeye ya da müşteriye hiçbir mesaj gönderilmez, gelen mesaj
 * kaydedilmez ve telefon doğrulaması çalışmaz. Kod ve tablolar duruyor:
 * yeniden açmak için bu değer `true` yapılır (önce sahibine sorulur).
 */
export const PLATFORM_WHATSAPP_ACTIVE: boolean = false;

/** Meta'daki telefon numarası kimliği (+90 850 885 43 98). Gizli bilgi değil. */
export const WHATSAPP_DEFAULT_PHONE_NUMBER_ID = "1539420555911356";
/** WhatsApp Business hesabı (WABA) kimliği: şablon durumunu Meta'dan sorgulamak için. */
export const WHATSAPP_DEFAULT_WABA_ID = "1694391215609754";

export const WHATSAPP_TEMPLATE_LANGUAGE = "tr";

export const WHATSAPP_TEMPLATES = {
  vendorNewOrder: "isletme_yeni_siparis",
  customerConfirmed: "musteri_siparis_onaylandi",
  customerOnTheWay: "musteri_siparis_yolda",
  customerReadyPickup: "musteri_siparis_hazir_gel_al",
  customerCancelled: "musteri_siparis_iptal",
} as const;

export type WhatsAppTemplateName = (typeof WHATSAPP_TEMPLATES)[keyof typeof WHATSAPP_TEMPLATES];

/**
 * Şablon gövdeleri (Meta'ya girilen metnin aynısı). Gönderilen mesajın
 * gelen kutusunda okunabilir kopyası için kullanılır; Meta'ya gönderilmez.
 */
export const WHATSAPP_TEMPLATE_BODIES: Record<WhatsAppTemplateName, string> = {
  isletme_yeni_siparis:
    "Silvan Cebimde üzerinden yeni bir sipariş aldınız.\n\nMüşteri: {{1}}\nSipariş: {{2}}\nTutar: {{3}}\nTeslimat: {{4}}\n\nSiparişi onaylamak için işletme panelinize girin.",
  musteri_siparis_onaylandi:
    "Siparişiniz onaylandı. {{1}} siparişinizi hazırlamaya başladı.\n\nSipariş tutarı: {{2}}\n\nSiparişin durumunu uygulamadan takip edebilirsiniz.",
  musteri_siparis_yolda:
    "Siparişiniz yola çıktı. {{1}} siparişinizi gönderdi, kısa süre içinde adresinizde olacak.\n\nKurye sizi arayabilir, lütfen telefonunuzu yakınınızda tutun.",
  musteri_siparis_hazir_gel_al:
    "Siparişiniz hazır. {{1}} siparişinizi hazırladı, gelip teslim alabilirsiniz.\n\nAdres: {{2}}\n\nYol tarifi ve sipariş ayrıntıları uygulamada.",
  musteri_siparis_iptal:
    "Siparişiniz iptal edildi.\n\nİşletme: {{1}}\nTutar: {{2}}\n\nSorunuz olursa bu mesaja cevap yazabilirsiniz.",
};

/** Şablon metnini değişkenlerle doldurur (yalnız gelen kutusundaki kopya için). */
export function renderTemplate(name: WhatsAppTemplateName, params: string[]): string {
  return WHATSAPP_TEMPLATE_BODIES[name].replace(/\{\{(\d+)\}\}/g, (whole, index: string) => {
    const value = params[Number(index) - 1];
    return value === undefined ? whole : value;
  });
}

/**
 * WhatsApp numara kimliği: başında + olmadan ülke koduyla rakamlar
 * ("0532 000 00 00" → "905320000000"). Türkiye'de yalnız cep telefonu
 * (WhatsApp sabit hatta mesaj iletmez); "+" ile yazılmış yabancı numara da
 * olur. Geçersizse null.
 */
export function toWhatsAppId(raw: string | null | undefined): string | null {
  const normalized = normalizePhone(raw);
  if (!normalized) return null;
  if (normalized.startsWith("90") && !/^905\d{9}$/.test(normalized)) return null;
  return normalized;
}

/** Ekranda gösterim: "905320000000" → "+90 532 000 00 00". */
export function formatWhatsAppId(waId: string): string {
  if (/^90\d{10}$/.test(waId)) {
    const local = waId.slice(2);
    return `+90 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6, 8)} ${local.slice(8)}`;
  }
  return `+${waId}`;
}

/**
 * Şablon değişkeni. Meta değişkende satır sonu, sekme ve 4'ten fazla art arda
 * boşluğu reddediyor; boş değer de kabul edilmiyor.
 */
export function templateParam(value: string | null | undefined, max = 200): string {
  const clean = (value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
  if (!clean) return "-";
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** "2× Lahmacun, 1× Ayran" — sığmazsa "… ve 3 ürün daha". */
export function orderItemsSummary(
  items: Array<{ name: string; quantity: number }>,
  max = 160,
): string {
  const parts = items.map((item) => `${item.quantity}× ${item.name.trim()}`);
  let text = "";
  for (let index = 0; index < parts.length; index++) {
    const next = text ? `${text}, ${parts[index]}` : (parts[index] ?? "");
    const remaining = parts.length - index - 1;
    const suffix = remaining > 0 ? ` ve ${remaining} ürün daha` : "";
    if (next.length + suffix.length > max && text) {
      return `${text} ve ${parts.length - index} ürün daha`;
    }
    text = next;
  }
  return text || "-";
}

/** İşletmenin teslimat türüne göre şablondaki "Teslimat" satırı. */
export function deliveryLabel(deliveryType: string | null | undefined): string {
  if (deliveryType === "gel_al") return "Gel-al (müşteri gelip alacak)";
  if (deliveryType === "kargo") return "Kargo";
  return "Adrese teslim";
}

/**
 * Durum değişince müşteriye gidecek şablon. Sipariş "onaylandı" durumunda
 * oluşturulduğu için onay mesajı işletme hazırlamaya başlayınca gider.
 * Teslim edildi mesajı yok: müşteri teslimatı zaten görüyor.
 */
export function customerTemplateForStatus(
  status: string,
  deliveryType: string | null | undefined,
): WhatsAppTemplateName | null {
  if (status === "preparing") return WHATSAPP_TEMPLATES.customerConfirmed;
  if (status === "on_the_way") {
    return deliveryType === "gel_al"
      ? WHATSAPP_TEMPLATES.customerReadyPickup
      : WHATSAPP_TEMPLATES.customerOnTheWay;
  }
  if (status === "cancelled") return WHATSAPP_TEMPLATES.customerCancelled;
  return null;
}

type TemplateComponent =
  | { type: "body"; parameters: Array<{ type: "text"; text: string }> }
  | {
      type: "button";
      sub_type: "url";
      index: "0";
      parameters: Array<{ type: "text"; text: string }>;
    };

/** Cloud API şablon mesajı gövdesi. */
export function buildTemplatePayload(input: {
  to: string;
  template: WhatsAppTemplateName;
  params: string[];
  /** Şablonda dinamik adresli düğme varsa adresin değişken kısmı. */
  urlButtonParam?: string | null;
}) {
  const components: TemplateComponent[] = [];
  if (input.params.length > 0) {
    components.push({
      type: "body",
      parameters: input.params.map((text) => ({ type: "text" as const, text })),
    });
  }
  if (input.urlButtonParam) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: input.urlButtonParam }],
    });
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: input.to,
    type: "template",
    template: {
      name: input.template,
      language: { code: WHATSAPP_TEMPLATE_LANGUAGE },
      ...(components.length > 0 ? { components } : {}),
    },
  };
}

/** Cloud API serbest metin mesajı (yalnız 24 saatlik pencerede). */
export function buildTextPayload(to: string, body: string) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { preview_url: false, body },
  };
}

/**
 * Şablonun değişken sayısı uymadı. Şablona Meta'da düğme eklendiyse
 * (ya da kaldırıldıysa) gönderim bu hatayla döner; düğme değişkeniyle
 * bir kez daha denenir.
 */
export function isTemplateParamMismatch(code: number | null | undefined): boolean {
  return code === 132000 || code === 131008;
}

export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Müşteri son 24 saatte yazdıysa serbest metinle cevap verilebilir. */
export function canReplyFreely(
  lastInboundAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!lastInboundAt) return false;
  const at = Date.parse(lastInboundAt);
  return Number.isFinite(at) && now - at < CUSTOMER_SERVICE_WINDOW_MS;
}

/** Cloud API hata kodlarının Türkçe açıklaması (gelen kutusu ve hata kaydı için). */
export function describeWhatsAppError(code: number | null | undefined, fallback?: string): string {
  switch (code) {
    case 131047:
      return "Müşteri son 24 saatte yazmadığı için serbest mesaj gönderilemez.";
    case 131026:
      return "Numara WhatsApp kullanmıyor ya da mesajı alamıyor.";
    case 131049:
      return "Meta bu kişiye şu an pazarlama sınırı nedeniyle mesaj iletmedi.";
    case 132001:
      return "Şablon bulunamadı ya da henüz onaylanmadı.";
    case 132000:
    case 131008:
      return "Şablonun değişken sayısı Meta'daki şablonla uyuşmuyor.";
    case 190:
      return "WhatsApp erişim anahtarı geçersiz ya da süresi dolmuş.";
    case 131056:
      return "Bu numaraya kısa sürede çok fazla mesaj gönderildi.";
    case 130429:
      return "Gönderim hızı sınırına takıldı.";
    default:
      return fallback?.trim() || "WhatsApp mesajı gönderilemedi.";
  }
}

export type WhatsAppInboundMessage = {
  waMessageId: string;
  waId: string;
  contactName: string | null;
  body: string;
  timestamp: string;
};

export type WhatsAppStatusUpdate = {
  waMessageId: string;
  status: string;
  errorCode: number | null;
  errorMessage: string | null;
};

const MEDIA_LABELS: Record<string, string> = {
  image: "[Fotoğraf]",
  video: "[Video]",
  audio: "[Ses kaydı]",
  voice: "[Ses kaydı]",
  document: "[Belge]",
  sticker: "[Çıkartma]",
  location: "[Konum]",
  contacts: "[Kişi kartı]",
  reaction: "[Tepki]",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function inboundBody(message: Record<string, unknown>): string {
  const type = asString(message["type"]) ?? "unknown";
  const text = asRecord(message["text"]);
  if (type === "text" && text) return asString(text["body"]) ?? "";
  const button = asRecord(message["button"]);
  if (type === "button" && button) return asString(button["text"]) ?? "[Düğme]";
  const interactive = asRecord(message["interactive"]);
  if (type === "interactive" && interactive) {
    const reply = asRecord(interactive["button_reply"]) ?? asRecord(interactive["list_reply"]);
    return asString(reply?.["title"]) ?? "[Seçim]";
  }
  const media = asRecord(message[type]);
  const caption = asString(media?.["caption"]);
  const label = MEDIA_LABELS[type] ?? "[Desteklenmeyen mesaj]";
  return caption ? `${label} ${caption}` : label;
}

/**
 * Şablon olayı: Meta şablonu onayladı / reddetti / durdurdu ya da kategorisini
 * değiştirdi (Bilgilendirme → Pazarlama olursa mesaj başı ücret artar).
 */
export type WhatsAppTemplateEvent = {
  name: string;
  language: string | null;
  kind: "status" | "category";
  /** APPROVED, REJECTED, PAUSED, DISABLED… ya da yeni kategori (MARKETING…). */
  value: string;
  reason: string | null;
  previousCategory: string | null;
};

/** Meta'nın web kancası gövdesinden mesajları, durumları ve şablon olaylarını ayıklar. */
export function parseWhatsAppWebhook(payload: unknown): {
  messages: WhatsAppInboundMessage[];
  statuses: WhatsAppStatusUpdate[];
  templates: WhatsAppTemplateEvent[];
} {
  const messages: WhatsAppInboundMessage[] = [];
  const statuses: WhatsAppStatusUpdate[] = [];
  const templates: WhatsAppTemplateEvent[] = [];
  const root = asRecord(payload);
  if (!root || root["object"] !== "whatsapp_business_account") {
    return { messages, statuses, templates };
  }

  for (const entry of asArray(root["entry"])) {
    for (const change of asArray(asRecord(entry)?.["changes"])) {
      const field = asString(asRecord(change)?.["field"]);
      const value = asRecord(asRecord(change)?.["value"]);
      if (!value) continue;

      if (field === "message_template_status_update" || field === "template_category_update") {
        const name = asString(value["message_template_name"]);
        const kindValue =
          field === "message_template_status_update"
            ? asString(value["event"])
            : (asString(value["new_category"]) ?? asString(value["correct_category"]));
        if (name && kindValue) {
          const reason = asString(value["reason"]);
          templates.push({
            name,
            language: asString(value["message_template_language"]),
            kind: field === "message_template_status_update" ? "status" : "category",
            value: kindValue.toUpperCase(),
            reason: reason && reason.toUpperCase() !== "NONE" ? reason : null,
            previousCategory: asString(value["previous_category"]),
          });
        }
        continue;
      }

      const names = new Map<string, string>();
      for (const contact of asArray(value["contacts"])) {
        const record = asRecord(contact);
        const waId = asString(record?.["wa_id"]);
        const name = asString(asRecord(record?.["profile"])?.["name"]);
        if (waId && name) names.set(waId, name);
      }

      for (const raw of asArray(value["messages"])) {
        const message = asRecord(raw);
        const waMessageId = asString(message?.["id"]);
        const waId = asString(message?.["from"]);
        if (!message || !waMessageId || !waId) continue;
        const seconds = Number(message["timestamp"]);
        messages.push({
          waMessageId,
          waId,
          contactName: names.get(waId) ?? null,
          body: inboundBody(message).slice(0, 4000),
          timestamp: Number.isFinite(seconds)
            ? new Date(seconds * 1000).toISOString()
            : new Date().toISOString(),
        });
      }

      for (const raw of asArray(value["statuses"])) {
        const status = asRecord(raw);
        const waMessageId = asString(status?.["id"]);
        const state = asString(status?.["status"]);
        if (!status || !waMessageId || !state) continue;
        const firstError = asRecord(asArray(status["errors"])[0]);
        const code = Number(firstError?.["code"]);
        const details = asString(asRecord(firstError?.["error_data"])?.["details"]);
        statuses.push({
          waMessageId,
          status: state,
          errorCode: Number.isFinite(code) ? code : null,
          errorMessage: firstError
            ? (details ?? asString(firstError["message"]) ?? asString(firstError["title"]))
            : null,
        });
      }
    }
  }
  return { messages, statuses, templates };
}

const TEMPLATE_STATUS_LABELS: Record<string, string> = {
  APPROVED: "onaylandı",
  REJECTED: "reddedildi",
  PAUSED: "Meta tarafından durduruldu",
  DISABLED: "kapatıldı",
  PENDING_DELETION: "silinmek üzere",
  FLAGGED: "işaretlendi (kalite düşük)",
  IN_APPEAL: "itirazda",
  REINSTATED: "yeniden açıldı",
};

const TEMPLATE_CATEGORY_LABELS: Record<string, string> = {
  UTILITY: "Bilgilendirme",
  MARKETING: "Pazarlama",
  AUTHENTICATION: "Kimlik doğrulama",
};

/** Kurucuya gidecek bildirim metni: "Şablon onaylandı: musteri_siparis_yolda". */
export function describeTemplateEvent(event: WhatsAppTemplateEvent): {
  title: string;
  body: string;
} {
  if (event.kind === "category") {
    const label = TEMPLATE_CATEGORY_LABELS[event.value] ?? event.value;
    return {
      title: `WhatsApp şablonu ${label} kategorisine alındı`,
      body:
        event.value === "MARKETING"
          ? `${event.name}: Meta kategoriyi Pazarlama yaptı, mesaj başı ücret artar.`
          : `${event.name}: yeni kategori ${label}.`,
    };
  }
  const label = TEMPLATE_STATUS_LABELS[event.value] ?? event.value.toLowerCase();
  return {
    title: `WhatsApp şablonu ${label}`,
    body: event.reason ? `${event.name} — sebep: ${event.reason}` : event.name,
  };
}

/** Durum sırası: geri gitmesin (Meta "delivered"ı "read"den sonra da yollayabilir). */
const STATUS_RANK: Record<string, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

export function shouldAdvanceStatus(current: string, next: string): boolean {
  return (STATUS_RANK[next] ?? -1) > (STATUS_RANK[current] ?? -1);
}

export type WhatsAppMessageRow = {
  id: string;
  direction: "in" | "out" | string;
  wa_id: string;
  contact_name: string | null;
  body: string;
  template_name: string | null;
  status: string;
  error: string | null;
  read_at: string | null;
  created_at: string;
  order_id: string | null;
};

export type WhatsAppConversation = {
  waId: string;
  name: string | null;
  lastBody: string;
  lastAt: string;
  lastDirection: string;
  unread: number;
  lastInboundAt: string | null;
};

/**
 * Mesajları kişilere göre gruplar; en son konuşulan üstte. Ad, kişinin
 * WhatsApp profilinden (gelen mesaj) ya da siparişteki alıcı adından gelir.
 */
export function groupWhatsAppConversations(rows: WhatsAppMessageRow[]): WhatsAppConversation[] {
  const byId = new Map<string, WhatsAppConversation>();
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const row of sorted) {
    let item = byId.get(row.wa_id);
    if (!item) {
      item = {
        waId: row.wa_id,
        name: null,
        lastBody: row.body,
        lastAt: row.created_at,
        lastDirection: row.direction,
        unread: 0,
        lastInboundAt: null,
      };
      byId.set(row.wa_id, item);
    }
    if (!item.name && row.contact_name) item.name = row.contact_name;
    if (row.direction === "in") {
      if (!item.lastInboundAt) item.lastInboundAt = row.created_at;
      if (!row.read_at) item.unread += 1;
    }
  }
  return [...byId.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

export type WhatsAppTemplateState = {
  name: string;
  /** Son durum olayı: APPROVED, REJECTED, PAUSED… (yoksa null = henüz haber yok). */
  status: string | null;
  statusAt: string | null;
  reason: string | null;
  /** Meta kategoriyi değiştirdiyse yeni kategori. */
  category: string | null;
};

/**
 * Denetim kaydındaki şablon olaylarından her şablonun en son durumu.
 * Bizim şablonlarımız (beş sipariş şablonu + telefon doğrulama) her zaman listelenir; Meta henüz haber vermediyse
 * durum "bekleniyor" olarak görünür.
 */
export function latestTemplateStates(
  rows: Array<{ action: string; detail: Record<string, unknown>; created_at: string }>,
): WhatsAppTemplateState[] {
  const states = new Map<string, WhatsAppTemplateState>();
  // Telefon doğrulama şablonu sipariş şablonlarından ayrı (Kimlik doğrulama
  // kategorisi) ama onay durumu aynı yerde izlenir.
  for (const name of [...Object.values(WHATSAPP_TEMPLATES), "telefon_dogrulama"]) {
    states.set(name, { name, status: null, statusAt: null, reason: null, category: null });
  }
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const row of sorted) {
    const name = typeof row.detail["template"] === "string" ? row.detail["template"] : null;
    const value = typeof row.detail["value"] === "string" ? row.detail["value"] : null;
    if (!name || !value) continue;
    const state = states.get(name) ?? {
      name,
      status: null,
      statusAt: null,
      reason: null,
      category: null,
    };
    if (row.action === "whatsapp.template_status" && state.status === null) {
      state.status = value;
      state.statusAt = row.created_at;
      state.reason = typeof row.detail["reason"] === "string" ? row.detail["reason"] : null;
    }
    if (row.action === "whatsapp.template_category" && state.category === null) {
      state.category = value;
    }
    states.set(name, state);
  }
  return [...states.values()];
}

/**
 * Meta'dan doğrudan okunan güncel durum varsa onu esas alır (web kancası
 * olayı kaçmış ya da abonelikten önce gelmiş olabilir); yoksa kayıttaki
 * son olay kalır. Ret sebebi yalnız kayıtta bulunur, korunur.
 */
export function mergeLiveTemplateStates(
  states: WhatsAppTemplateState[],
  live: ReadonlyMap<string, { status: string; category: string | null }> | null,
): WhatsAppTemplateState[] {
  if (!live) return states;
  return states.map((state) => {
    const current = live.get(state.name);
    // Meta listesinde hiç yoksa şablon oluşturulmamış (ya da silinmiş).
    if (!current) return { ...state, status: "NOT_FOUND", statusAt: null, reason: null };
    return {
      ...state,
      status: current.status,
      category: current.category ?? state.category,
      reason: current.status === state.status ? state.reason : null,
    };
  });
}

/** Şablon durumunun Türkçe etiketi ve tonu (panel rozeti). */
export function templateStateLabel(state: WhatsAppTemplateState): {
  label: string;
  tone: "ok" | "warn" | "wait";
} {
  if (!state.status) return { label: "Onay bekleniyor", tone: "wait" };
  if (state.status === "APPROVED") {
    return state.category === "MARKETING"
      ? { label: "Onaylı · Pazarlama", tone: "warn" }
      : { label: "Onaylı", tone: "ok" };
  }
  if (state.status === "REJECTED") return { label: "Reddedildi", tone: "warn" };
  if (state.status === "PAUSED") return { label: "Durduruldu", tone: "warn" };
  if (state.status === "DISABLED") return { label: "Kapatıldı", tone: "warn" };
  if (state.status === "PENDING" || state.status === "IN_APPEAL") {
    return { label: "İnceleniyor", tone: "wait" };
  }
  if (state.status === "NOT_FOUND") return { label: "Meta'da oluşturulmadı", tone: "warn" };
  return { label: state.status.toLowerCase(), tone: "wait" };
}
