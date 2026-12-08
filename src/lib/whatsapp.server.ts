import { createHmac, timingSafeEqual } from "crypto";
import {
  WHATSAPP_DEFAULT_PHONE_NUMBER_ID,
  WHATSAPP_DEFAULT_WABA_ID,
  WHATSAPP_GRAPH_VERSION,
  buildTemplatePayload,
  buildTextPayload,
  describeWhatsAppError,
  isTemplateParamMismatch,
  renderTemplate,
  type WhatsAppTemplateName,
} from "./whatsapp";

/**
 * WhatsApp Cloud API gönderimi (yalnız sunucu).
 *
 * Gizli ayarlar (Lovable → Cloud → Secrets):
 * - WHATSAPP_ACCESS_TOKEN: sistem kullanıcısının kalıcı anahtarı. Yoksa
 *   hiçbir mesaj gönderilmez, sipariş akışı etkilenmez.
 * - WHATSAPP_PHONE_NUMBER_ID: isteğe bağlı; yoksa 0850 numarasının kimliği.
 * - WHATSAPP_APP_SECRET: Meta uygulamasının "Uygulama gizli anahtarı"; web
 *   kancası isteklerinin imzası bununla doğrulanır.
 * - WHATSAPP_VERIFY_TOKEN: web kancası kurulurken Meta'ya da yazılan,
 *   bizim belirlediğimiz doğrulama metni.
 */

type GraphResult =
  { ok: true; waMessageId: string | null } | { ok: false; code: number | null; message: string };

export function whatsappAccessToken(): string | null {
  const token = process.env["WHATSAPP_ACCESS_TOKEN"]?.trim();
  return token ? token : null;
}

export function whatsappConfigured(): boolean {
  return whatsappAccessToken() !== null;
}

function phoneNumberId(): string {
  return process.env["WHATSAPP_PHONE_NUMBER_ID"]?.trim() || WHATSAPP_DEFAULT_PHONE_NUMBER_ID;
}

async function callGraph(payload: unknown): Promise<GraphResult> {
  const token = whatsappAccessToken();
  if (!token) return { ok: false, code: null, message: "WHATSAPP_ACCESS_TOKEN tanımlı değil." };
  try {
    const response = await fetch(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${phoneNumberId()}/messages`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const json = (await response.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
      error?: { code?: number; message?: string; error_data?: { details?: string } };
    } | null;
    if (response.ok && !json?.error) {
      return { ok: true, waMessageId: json?.messages?.[0]?.id ?? null };
    }
    const code = typeof json?.error?.code === "number" ? json.error.code : null;
    const message =
      json?.error?.error_data?.details ?? json?.error?.message ?? `HTTP ${response.status}`;
    return { ok: false, code, message };
  } catch (error) {
    return {
      ok: false,
      code: null,
      message: error instanceof Error ? error.message : "Bağlantı hatası",
    };
  }
}

async function reportFailure(context: string, code: number | null, message: string) {
  try {
    const { recordAppError } = await import("./errors.server");
    await recordAppError({
      source: "server",
      message: `[whatsapp] ${context}: ${describeWhatsAppError(code, message)}`,
      stack: code ? `Meta hata kodu ${code}: ${message}` : message,
    });
  } catch {
    // Hata kaydı da yazılamazsa sessiz geç; sipariş akışı bozulmamalı.
  }
}

function isUniqueViolation(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && (error.code === "23505" || /duplicate key/i.test(error.message ?? "")));
}

export type SendOrderTemplateResult = "sent" | "duplicate" | "skipped" | "failed";

/**
 * Siparişe bağlı şablon mesajı. Aynı sipariş için aynı şablon bir kez gider:
 * önce kayıt açılır (tekil anahtar), sonra gönderilir.
 */
export async function sendOrderTemplate(input: {
  orderId: string;
  restaurantId: string | null;
  to: string;
  template: WhatsAppTemplateName;
  params: string[];
  /** Şablona Meta'da dinamik adresli düğme eklendiyse kullanılacak değer. */
  urlButtonParam?: string | null;
  contactName?: string | null;
}): Promise<SendOrderTemplateResult> {
  if (!whatsappConfigured()) return "skipped";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const claim = await supabaseAdmin
    .from("whatsapp_messages")
    .insert({
      direction: "out",
      wa_id: input.to,
      contact_name: input.contactName ?? null,
      body: renderTemplate(input.template, input.params),
      template_name: input.template,
      order_id: input.orderId,
      restaurant_id: input.restaurantId,
      status: "pending",
    })
    .select("id")
    .single();
  if (claim.error) {
    if (isUniqueViolation(claim.error)) return "duplicate";
    throw new Error(claim.error.message);
  }

  let result = await callGraph(
    buildTemplatePayload({ to: input.to, template: input.template, params: input.params }),
  );
  if (!result.ok && isTemplateParamMismatch(result.code) && input.urlButtonParam) {
    result = await callGraph(
      buildTemplatePayload({
        to: input.to,
        template: input.template,
        params: input.params,
        urlButtonParam: input.urlButtonParam,
      }),
    );
  }

  const now = new Date().toISOString();
  if (result.ok) {
    await supabaseAdmin
      .from("whatsapp_messages")
      .update({ status: "sent", wa_message_id: result.waMessageId, updated_at: now })
      .eq("id", claim.data.id);
    return "sent";
  }

  await supabaseAdmin
    .from("whatsapp_messages")
    .update({
      status: "failed",
      error: describeWhatsAppError(result.code, result.message),
      updated_at: now,
    })
    .eq("id", claim.data.id);
  await reportFailure(`${input.template} gönderilemedi`, result.code, result.message);
  return "failed";
}

/**
 * Telefon doğrulama kodu (Kimlik doğrulama kategorisindeki `telefon_dogrulama`
 * şablonu). Gelen kutusuna kodun kendisi yazılmaz: kurucu panelinde kod
 * görünmesin, yalnız iletim durumu izlensin.
 */
export async function sendPhoneVerificationCode(
  to: string,
  code: string,
): Promise<{ ok: true } | { ok: false; code: number | null; message: string }> {
  if (!whatsappConfigured()) return { ok: false, code: null, message: "not_configured" };
  const { buildAuthTemplatePayload, PHONE_VERIFICATION_TEMPLATE } =
    await import("./phone-verification");
  const result = await callGraph(buildAuthTemplatePayload(to, code));
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    await supabaseAdmin.from("whatsapp_messages").insert({
      direction: "out",
      wa_id: to,
      body: "Telefon doğrulama kodu gönderildi (kod gizli).",
      template_name: PHONE_VERIFICATION_TEMPLATE,
      status: result.ok ? "sent" : "failed",
      wa_message_id: result.ok ? result.waMessageId : null,
      error: result.ok ? null : describeWhatsAppError(result.code, result.message),
      created_at: now,
      updated_at: now,
    });
  } catch {
    console.error("[whatsapp] doğrulama mesajı kaydı yazılamadı");
  }
  if (result.ok) return { ok: true };
  await reportFailure(`${PHONE_VERIFICATION_TEMPLATE} gönderilemedi`, result.code, result.message);
  return { ok: false, code: result.code, message: result.message };
}

/**
 * Şablonun Meta'daki güncel durumu (APPROVED, PENDING, REJECTED…). Web kancası
 * olayı kaçarsa da doğru durumu görmek için doğrudan sorulur. Okunamazsa null.
 */
export async function fetchTemplateStatus(name: string): Promise<string | null> {
  const token = whatsappAccessToken();
  if (!token) return null;
  const waba = process.env["WHATSAPP_WABA_ID"]?.trim() || WHATSAPP_DEFAULT_WABA_ID;
  try {
    const url = new URL(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${waba}/message_templates`,
    );
    url.searchParams.set("name", name);
    url.searchParams.set("fields", "name,status,language");
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const json = (await response.json().catch(() => null)) as {
      data?: Array<{ name?: string; status?: string; language?: string }>;
    } | null;
    const match = (json?.data ?? []).find(
      (item) => item.name === name && (!item.language || item.language === "tr"),
    );
    return match?.status ?? null;
  } catch {
    return null;
  }
}

/**
 * Hesaptaki tüm şablonların Meta'daki güncel durumu (Türkçe olanlar):
 * ad → { durum, kategori }. Web kancası aboneliğinden önce gelen onay
 * haberleri sistemde yok; panel durumu buradan da okur. Okunamazsa null.
 */
export async function fetchAllTemplateStatuses(): Promise<Map<
  string,
  { status: string; category: string | null }
> | null> {
  const token = whatsappAccessToken();
  if (!token) return null;
  const waba = process.env["WHATSAPP_WABA_ID"]?.trim() || WHATSAPP_DEFAULT_WABA_ID;
  try {
    const url = new URL(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${waba}/message_templates`,
    );
    url.searchParams.set("fields", "name,status,category,language");
    url.searchParams.set("limit", "100");
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const json = (await response.json().catch(() => null)) as {
      data?: Array<{ name?: string; status?: string; category?: string; language?: string }>;
    } | null;
    const out = new Map<string, { status: string; category: string | null }>();
    for (const item of json?.data ?? []) {
      if (!item.name || !item.status) continue;
      if (item.language && item.language !== "tr") continue;
      out.set(item.name, { status: item.status, category: item.category ?? null });
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Bildirim hattına yazana otomatik yönlendirme cevabı. Kişi az önce yazdığı
 * için 24 saatlik pencere açık; şablon gerekmez, ücretsizdir.
 */
export async function sendAutoReplyText(input: {
  to: string;
  body: string;
  restaurantId?: string | null;
  orderId?: string | null;
}): Promise<boolean> {
  if (!whatsappConfigured()) return false;
  const { AUTO_REPLY_MARK } = await import("./order-contact");
  const result = await callGraph(buildTextPayload(input.to, input.body));
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    await supabaseAdmin.from("whatsapp_messages").insert({
      direction: "out",
      wa_id: input.to,
      body: input.body,
      template_name: AUTO_REPLY_MARK,
      restaurant_id: input.restaurantId ?? null,
      order_id: input.orderId ?? null,
      status: result.ok ? "sent" : "failed",
      wa_message_id: result.ok ? result.waMessageId : null,
      error: result.ok ? null : describeWhatsAppError(result.code, result.message),
      created_at: now,
      updated_at: now,
    });
  } catch {
    console.error("[whatsapp] otomatik cevap kaydı yazılamadı");
  }
  return result.ok;
}

/** Gelen kutusundan serbest metin cevap (müşteri son 24 saatte yazmış olmalı). */
export async function sendWhatsAppText(input: {
  to: string;
  body: string;
  sentBy: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!whatsappConfigured()) {
    return { ok: false, error: "WhatsApp bağlantısı henüz kurulmadı (erişim anahtarı yok)." };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const result = await callGraph(buildTextPayload(input.to, input.body));
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
    direction: "out",
    wa_id: input.to,
    body: input.body,
    sent_by: input.sentBy,
    status: result.ok ? "sent" : "failed",
    wa_message_id: result.ok ? result.waMessageId : null,
    error: result.ok ? null : describeWhatsAppError(result.code, result.message),
    created_at: now,
    updated_at: now,
  });
  if (error) throw new Error(error.message);
  if (result.ok) return { ok: true };
  return { ok: false, error: describeWhatsAppError(result.code, result.message) };
}

/**
 * Meta web kancası imzası: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256
 * (uygulama gizli anahtarı, ham gövde). Sabit sürede karşılaştırılır.
 */
export function verifyMetaSignature(
  rawBody: string,
  header: string | null | undefined,
  appSecret: string,
): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice("sha256=".length), "utf8");
  const expected = Buffer.from(
    createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"),
    "utf8",
  );
  return given.length === expected.length && timingSafeEqual(given, expected);
}
