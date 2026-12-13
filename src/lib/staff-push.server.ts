import type { FcmPayload } from "./fcm.server";
import { applicationRecipients, staffPushMessage, type StaffPushEvent } from "./staff-push";

/**
 * Yetkili bildirimlerinin gönderimi (yalnız sunucu).
 *
 * Kural: bildirim yalnız kurucuya ve aktif bölge sayfa yöneticilerine gider.
 * Çağıran hangi kimlikleri verirse versin `filterStaffUserIds` alıcıları
 * gönderim anında veritabanındaki yetkiye göre yeniden süzer; yetkisi
 * kaldırılan kişinin cihazına bildirim gitmez.
 *
 * Gönderim hatası asıl işlemi (başvuru, silme talebi) asla bozmaz.
 */

export type StaffPushSummary = {
  devices: number;
  sent: number;
  invalid: number;
  failed: number;
  unconfigured: boolean;
  codes: string[];
};

const EMPTY_SUMMARY: StaffPushSummary = {
  devices: 0,
  sent: 0,
  invalid: 0,
  failed: 0,
  unconfigured: false,
  codes: [],
};

async function adminClient() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

type AdminClient = Awaited<ReturnType<typeof adminClient>>;

async function founderIds(supabaseAdmin: AdminClient): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "founder");
  if (error) throw new Error(error.message);
  return [...new Set((data ?? []).map((row) => row.user_id))];
}

async function activePageManagers(supabaseAdmin: AdminClient) {
  const { data, error } = await supabaseAdmin
    .from("page_manager_roles")
    .select("user_id, city, district")
    .eq("is_active", true);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Kimlikleri yetkililerle (kurucu + aktif bölge yöneticisi) sınırlar. */
export async function filterStaffUserIds(userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const supabaseAdmin = await adminClient();
  const [founders, managers] = await Promise.all([
    founderIds(supabaseAdmin),
    activePageManagers(supabaseAdmin),
  ]);
  const staff = new Set([...founders, ...managers.map((row) => row.user_id)]);
  return [...new Set(userIds)].filter((id) => staff.has(id));
}

/** Hesap yetkili mi (kurucu ya da aktif bölge yöneticisi)? */
export async function isStaffUser(userId: string): Promise<boolean> {
  return (await filterStaffUserIds([userId])).length === 1;
}

/** Yetkililerin kayıtlı cihazlarına gönderir; geçersiz jetonları temizler. */
export async function sendStaffPush(
  userIds: string[],
  payload: FcmPayload,
): Promise<StaffPushSummary> {
  const recipients = await filterStaffUserIds(userIds);
  if (recipients.length === 0) return { ...EMPTY_SUMMARY };

  const supabaseAdmin = await adminClient();
  const { data: rows, error } = await supabaseAdmin
    .from("fcm_tokens")
    .select("id, token")
    .in("user_id", recipients);
  if (error) throw new Error(error.message);
  const tokens = rows ?? [];
  if (tokens.length === 0) return { ...EMPTY_SUMMARY };

  const { sendFcmToToken } = await import("./fcm.server");
  const reports = await Promise.all(
    tokens.map(async (row) => ({ row, report: await sendFcmToToken(row.token, payload) })),
  );

  const summary: StaffPushSummary = { ...EMPTY_SUMMARY, devices: tokens.length, codes: [] };
  const invalidIds: string[] = [];
  for (const { row, report } of reports) {
    if (report.result === "sent") summary.sent += 1;
    else if (report.result === "invalid_token") {
      summary.invalid += 1;
      invalidIds.push(row.id);
    } else if (report.result === "unconfigured") summary.unconfigured = true;
    else {
      summary.failed += 1;
      if (report.code && !summary.codes.includes(report.code)) summary.codes.push(report.code);
    }
  }
  if (invalidIds.length > 0) {
    const { error: cleanupError } = await supabaseAdmin
      .from("fcm_tokens")
      .delete()
      .in("id", invalidIds);
    if (cleanupError) console.error("[staff-push] geçersiz jetonlar silinemedi");
  }
  return summary;
}

async function sendEvent(
  userIds: string[],
  event: StaffPushEvent,
  detail: Parameters<typeof staffPushMessage>[1],
  collapseKey?: string,
): Promise<void> {
  try {
    const message = staffPushMessage(event, detail);
    await sendStaffPush(userIds, {
      ...message,
      ...(collapseKey ? { collapseKey } : {}),
      urgent: true,
    });
  } catch (error) {
    console.error("[staff-push] bildirim gönderilemedi", {
      event,
      message: error instanceof Error ? error.message.slice(0, 200) : "bilinmiyor",
    });
  }
}

/** Yeni işletme başvurusu: kurucular + başvurunun ilçesindeki bölge yöneticileri. */
export async function notifyStaffOfNewApplication(input: {
  businessName: string;
  city: string | null;
  district: string | null;
}): Promise<void> {
  try {
    const supabaseAdmin = await adminClient();
    const [founders, managers] = await Promise.all([
      founderIds(supabaseAdmin),
      activePageManagers(supabaseAdmin),
    ]);
    const recipients = applicationRecipients(founders, managers, input.city, input.district);
    await sendEvent(recipients, "new_application", {
      businessName: input.businessName,
      district: input.district,
    });
  } catch (error) {
    console.error("[staff-push] başvuru alıcıları okunamadı", {
      message: error instanceof Error ? error.message.slice(0, 200) : "bilinmiyor",
    });
  }
}

/**
 * Yeni hesap silme talebi: yalnız kurucular (silme kararını yalnız sahip verir).
 * `requesterId` yalnız aynı kişinin tekrarlanan talebini tek bildirimde
 * birleştirmek için kullanılır; bildirim metnine girmez.
 */
export async function notifyStaffOfDeletionRequest(requesterId: string): Promise<void> {
  try {
    await sendEvent(
      await founderIds(await adminClient()),
      "deletion_request",
      {},
      `deletion-${requesterId}`.slice(0, 64),
    );
  } catch (error) {
    console.error("[staff-push] silme talebi alıcıları okunamadı", {
      message: error instanceof Error ? error.message.slice(0, 200) : "bilinmiyor",
    });
  }
}
