import { PANEL_UNAUTHORIZED_MESSAGE } from "@/lib/otp";

const DEFAULT_ORIGIN = "https://uygulamamcebimde.online";

/** Sıfırlama bağlantısı yalnız uygulamanın kendi adreslerine döner. */
export function resolveResetOrigin(origin: string | null | undefined): string {
  if (!origin) return DEFAULT_ORIGIN;
  try {
    const url = new URL(origin);
    const host = url.hostname;
    const allowed =
      host === "uygulamamcebimde.online" ||
      host === "www.uygulamamcebimde.online" ||
      host.endsWith(".lovable.app") ||
      host === "localhost";
    return allowed ? url.origin : DEFAULT_ORIGIN;
  } catch {
    return DEFAULT_ORIGIN;
  }
}

/** Hesap yönetim paneline girebilir mi: ana hesap sahibi ya da etkin bölge yöneticisi. */
export async function isPanelAccount(userId: string): Promise<boolean> {
  const { isOwnerAccount, listPageManagerRegions } = await import("./founder.server");
  if (await isOwnerAccount(userId)) return true;
  return (await listPageManagerRegions(userId)).length > 0;
}

/** E-posta bir panel hesabına aitse hesabın kimliğini, değilse null döner. */
export async function findPanelAccountByEmail(email: string): Promise<string | null> {
  const { findAuthUserIdByEmail } = await import("./otp.server");
  const userId = await findAuthUserIdByEmail(email);
  if (!userId) return null;
  return (await isPanelAccount(userId)) ? userId : null;
}

/** Kararı sunucu verdiği için reddedilen deneme denetim kaydına yazılır. */
export async function recordPanelDenied(email: string, kind: "code" | "reset"): Promise<void> {
  const { logAudit, tooManyRecentLoginLogs } = await import("./audit.server");
  if (await tooManyRecentLoginLogs()) return;
  await logAudit({
    actorEmail: email,
    action: "auth.panel_recovery_denied",
    entity: "auth",
    status: "denied",
    detail: { kind },
  });
}

/**
 * Şifre sıfırlama bağlantısını yalnız panel hesabının kendi adresine yollar;
 * başka her adres için e-posta gitmez ve yetkisiz uyarısı döner.
 */
export async function sendPanelPasswordReset(
  email: string,
  origin: string | null | undefined,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const userId = await findPanelAccountByEmail(email);
  if (!userId) {
    await recordPanelDenied(email, "reset");
    return { ok: false, error: PANEL_UNAUTHORIZED_MESSAGE };
  }
  const { createServerAuthClient } = await import("./otp.server");
  const { error } = await createServerAuthClient().auth.resetPasswordForEmail(email, {
    redirectTo: `${resolveResetOrigin(origin)}/sifre-sifirlama`,
  });
  if (error) {
    console.error("[panel-reset] bağlantı gönderilemedi", error.message);
    return { ok: false, error: "Sıfırlama bağlantısı gönderilemedi. Lütfen tekrar deneyin." };
  }
  const { logAudit } = await import("./audit.server");
  await logAudit({
    actorId: userId,
    actorEmail: email,
    action: "auth.panel_password_reset_requested",
    entity: "auth",
    status: "success",
  });
  return { ok: true };
}
