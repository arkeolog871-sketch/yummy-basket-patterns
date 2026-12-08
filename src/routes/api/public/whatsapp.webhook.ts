import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";
import {
  describeWhatsAppError,
  parseWhatsAppWebhook,
  shouldAdvanceStatus,
  type WhatsAppTemplateEvent,
} from "@/lib/whatsapp";

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Meta WhatsApp web kancası.
 *
 * - GET: Meta'nın kurulum doğrulaması (hub.verify_token = WHATSAPP_VERIFY_TOKEN).
 * - POST: müşterilerin 0850 numarasına yazdığı mesajlar ve gönderilen
 *   mesajların durumları (iletildi / okundu / başarısız), şablon onay
 *   olayları. İmza
 *   (X-Hub-Signature-256, WHATSAPP_APP_SECRET) doğrulanmadan hiçbir kayıt
 *   yazılmaz. Meta aynı olayı tekrar gönderebilir; mesaj kimliği tekil.
 */
export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const verifyToken = process.env["WHATSAPP_VERIFY_TOKEN"]?.trim();
        if (!verifyToken) return json(503, { error: "whatsapp_not_configured" });
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token") ?? "";
        const challenge = url.searchParams.get("hub.challenge") ?? "";
        if (mode !== "subscribe" || !sameText(token, verifyToken)) {
          return json(403, { error: "verification_failed" });
        }
        return new Response(challenge, {
          status: 200,
          headers: { "content-type": "text/plain", "cache-control": "no-store" },
        });
      },

      POST: async ({ request }) => {
        const appSecret = process.env["WHATSAPP_APP_SECRET"]?.trim();
        if (!appSecret) return json(503, { error: "whatsapp_not_configured" });
        const raw = await request.text();
        if (raw.length > 1_000_000) return json(413, { error: "too_large" });

        const { verifyMetaSignature } = await import("@/lib/whatsapp.server");
        if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), appSecret)) {
          return json(401, { error: "invalid_signature" });
        }

        let payload: unknown;
        try {
          payload = JSON.parse(raw);
        } catch {
          return json(400, { error: "invalid_json" });
        }
        const { messages, statuses, templates } = parseWhatsAppWebhook(payload);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const newSenders = new Set<string>();
        for (const message of messages) {
          const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
            direction: "in",
            wa_id: message.waId,
            contact_name: message.contactName,
            body: message.body,
            wa_message_id: message.waMessageId,
            status: "received",
            created_at: message.timestamp,
            updated_at: new Date().toISOString(),
          });
          if (error && error.code !== "23505") {
            console.error("[whatsapp-webhook] gelen mesaj kaydedilemedi", { code: error.code });
          }
          // Meta aynı mesajı tekrar gönderebilir: yalnız yeni kaydedilen mesaj
          // yönlendirilir.
          if (!error) newSenders.add(message.waId);
        }

        // Bildirim hattı aracı değildir: müşteri işletmeye, işletme panele
        // yönlendirilir (bkz. whatsapp-routing.server.ts).
        if (newSenders.size > 0) {
          const { routeInboundMessage } = await import("@/lib/whatsapp-routing.server");
          for (const waId of newSenders) await routeInboundMessage(waId);
        }

        for (const update of statuses) {
          const { data: row } = await supabaseAdmin
            .from("whatsapp_messages")
            .select("id, status")
            .eq("wa_message_id", update.waMessageId)
            .maybeSingle();
          if (!row || !shouldAdvanceStatus(row.status, update.status)) continue;
          await supabaseAdmin
            .from("whatsapp_messages")
            .update({
              status: update.status,
              ...(update.status === "failed"
                ? { error: describeWhatsAppError(update.errorCode, update.errorMessage ?? "") }
                : {}),
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
        }

        for (const event of templates) await recordTemplateEvent(event);
        return json(200, { ok: true });
      },
    },
  },
});

/**
 * Şablon onaylandı / reddedildi / kategorisi değişti: denetim kaydına yazılır.
 * Kurucu panelindeki WhatsApp sekmesi şablonların son durumunu buradan okur.
 * Hata yutulur.
 */
async function recordTemplateEvent(event: WhatsAppTemplateEvent): Promise<void> {
  try {
    const { logAudit } = await import("@/lib/audit.server");
    await logAudit({
      actorId: null,
      action: event.kind === "category" ? "whatsapp.template_category" : "whatsapp.template_status",
      entity: "whatsapp_templates",
      entityId: null,
      status: event.value === "REJECTED" || event.value === "DISABLED" ? "error" : "success",
      detail: {
        template: event.name,
        language: event.language,
        value: event.value,
        reason: event.reason,
        previous_category: event.previousCategory,
      },
    });
  } catch {
    console.error("[whatsapp-webhook] şablon olayı kaydedilemedi");
  }
}
