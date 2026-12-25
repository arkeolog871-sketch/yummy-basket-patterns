import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { clientLoginReport } from "./client-audit-report";

const loginAttemptSchema = z.object({
  email: z.string().trim().email().max(200),
  status: z.enum(["success", "error", "denied"]),
  reason: z.string().trim().max(200).optional(),
});

const listSchema = z.object({
  limit: z.number().int().min(1).max(500).default(200),
  action: z.string().trim().max(60).optional(),
  status: z.enum(["all", "success", "error", "denied"]).default("all"),
});

/** E-postayı maskeler; denetim kaydına ham istemci verisi yazılmaz. */
function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.toLowerCase().split("@");
  const visible = local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(local.length - 2, 1))}@${domain}`;
}

/**
 * Tarayıcının giriş bildirimini ayrı adla kaydeder. Bildirim yalnız oturumu
 * doğrulanmış hesaptan kabul edilir ve hesap bilgisi oturumdan okunur;
 * oturumsuz istek denetim kaydına hiçbir şey yazamaz. Bu bildirim hiçbir
 * zaman başarılı, doğrulanmış kurucu girişi sayılmaz.
 */
export const logFounderLoginAttempt = createServerFn({ method: "POST" })
  .validator((input: unknown) => loginAttemptSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
    await enforceSensitiveRateLimit("founder-login-log", 20, 10 * 60 * 1000);
    const { readVerifiedCaller } = await import("./optional-session.server");
    const caller = await readVerifiedCaller();
    // Oturumsuz istek de aynı yanıtı alır; kayıt yazılmaz.
    if (!caller) return { ok: true };
    const { logAudit, tooManyRecentLoginLogs } = await import("./audit.server");
    if (await tooManyRecentLoginLogs()) return { ok: true };

    await logAudit(
      clientLoginReport({
        actorId: caller.userId,
        email: maskEmail(caller.email ?? data.email),
        status: data.status,
        ...(data.reason ? { reason: data.reason } : {}),
      }),
    );
    return { ok: true };
  });

export const listAuditLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => listSchema.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { assertFounder } = await import("./founder.server");
    await assertFounder(context.supabase, context.userId, context.claims as never);

    let query = context.supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data.limit);

    if (data.action) query = query.eq("action", data.action);
    if (data.status !== "all") query = query.eq("status", data.status);

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    // Eski kayıtlarda tam IP duruyor olabilir (kayıtlar değiştirilemez);
    // panele yalnız maskelenmiş adres döner.
    const { maskIpAddress } = await import("./trusted-ip");
    return (rows ?? []).map((row) => {
      const detail = row.detail;
      if (!detail || typeof detail !== "object" || Array.isArray(detail)) return row;
      const ip = detail["ip"];
      if (typeof ip !== "string") return row;
      return { ...row, detail: { ...detail, ip: maskIpAddress(ip) } };
    });
  });
