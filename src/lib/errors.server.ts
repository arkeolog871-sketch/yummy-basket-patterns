import { getRequestHeader } from "@tanstack/react-start/server";
import { EMAIL_IN_TEXT } from "./error-noise";
import { maskIpAddress } from "./trusted-ip";
import { diagnosticBrowser } from "./diagnostic-browser";
import { errorRepeatUpdate } from "./error-dedupe";

const MESSAGE_LIMIT = 500;
const STACK_LIMIT = 4_000;

function clientMeta(): { ip: string | null; userAgent: string | null } {
  try {
    return {
      // Yalnız maskeli ağ adresi ve genel tarayıcı/işletim sistemi kategorisi.
      ip: maskIpAddress(getRequestHeader("cf-connecting-ip")),
      userAgent: diagnosticBrowser(getRequestHeader("user-agent")),
    };
  } catch {
    return { ip: null, userAgent: null };
  }
}

/** Hassas veriyi kayda taşımamak için mesaj/izi temizler. */
function scrub(text: string): string {
  return text
    .replace(/(eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})/g, "[TOKEN]")
    .replace(EMAIL_IN_TEXT, "[EPOSTA]")
    .replace(
      /(?:password|secret|token|apikey|api_key|code)["'\s:=]+[^\s"'&]+/gi,
      "$&".slice(0, 0) + "[REDACTED]",
    );
}

export type ErrorRecordInput = {
  source: "client" | "server";
  message: string;
  stack?: string | null;
  path?: string | null;
  userId?: string | null;
};

/** Aynı hata kısa süre içinde tekrar gelirse yeni satır açmaz, sayacı artırır. */
export async function recordAppError(input: ErrorRecordInput): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const meta = clientMeta();
    const message = scrub(input.message).slice(0, MESSAGE_LIMIT);
    const path = input.path ? input.path.slice(0, 300) : null;

    const { data: existing } = await supabaseAdmin
      .from("app_errors")
      .select("id, occurrences")
      .eq("message", message)
      .eq("source", input.source)
      .eq("resolved", false)
      .limit(1)
      .maybeSingle();

    if (existing) {
      await supabaseAdmin
        .from("app_errors")
        // Girişsiz tarayıcı bildirimi var olan kaydın içeriğini değiştiremez;
        // yalnız sayaç ve son görülme ilerler (error-dedupe.ts).
        .update(
          errorRepeatUpdate({
            source: input.source,
            occurrences: existing.occurrences,
            path,
            userAgent: meta.userAgent,
            nowIso: new Date().toISOString(),
          }),
        )
        .eq("id", existing.id);
      return;
    }

    await supabaseAdmin.from("app_errors").insert({
      source: input.source,
      message,
      stack: input.stack ? scrub(input.stack).slice(0, STACK_LIMIT) : null,
      path,
      user_agent: meta.userAgent,
      ip: meta.ip,
      user_id: input.userId ?? null,
    });
  } catch (error) {
    console.error("[app-errors] kayıt yazılamadı", error);
  }
}

/**
 * Oturumsuz tarayıcı bildirimi veritabanına yazılmaz; teşhis için yalnız
 * sunucu günlüğüne, temizlenmiş ve kısaltılmış olarak düşer.
 */
export function logAnonymousClientError(message: string, path: string | null): void {
  console.warn("[app-errors] oturumsuz bildirim", {
    message: scrub(message).slice(0, MESSAGE_LIMIT),
    path: path ? path.slice(0, 300) : null,
  });
}
