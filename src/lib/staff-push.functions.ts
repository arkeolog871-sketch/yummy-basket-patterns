import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";

/**
 * Yetkili bildirimleri: cihaz kaydı, durum, deneme ve cihaz silme.
 *
 * Her işlem panel yetkisi ister (`assertPanelAccess`: kurucu için e-posta +
 * iki adımlı doğrulama, bölge yöneticisi için aktif bölge yetkisi). Müşteri
 * ve işletme hesapları cihaz kaydedemez, dolayısıyla bildirim de alamaz.
 */

export type StaffDevice = {
  id: string;
  createdAt: string;
  isThisDevice: boolean;
};

export type StaffPushStatus = {
  configured: boolean;
  devices: StaffDevice[];
};

export type StaffTestResult = {
  devices: number;
  sent: number;
  invalid: number;
  failed: number;
  unconfigured: boolean;
  codes: string[];
};

const deviceIdSchema = z.string().trim().min(8).max(64);

const registerSchema = z.object({
  token: z.string().trim().min(20).max(500),
  deviceId: deviceIdSchema.optional(),
});

/** Bu cihazın bildirim jetonunu panel kullanıcısının hesabına kaydeder. */
export const registerStaffDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => registerSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess } = await import("./founder.server");
      await assertPanelAccess(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      // Aynı cihazın eski jetonları yalnız çağıranın KENDİ kayıtlarından
      // silinir: cihaz kimliği istemciden gelir, başka bir yetkilinin cihaz
      // kimliğini gönderen kişi onun bildirim kaydını silememeli.
      if (data.deviceId) {
        const { error } = await supabaseAdmin
          .from("fcm_tokens")
          .delete()
          .eq("device_id", data.deviceId)
          .eq("user_id", context.userId)
          .neq("token", data.token);
        if (error) console.error("[staff-push] eski cihaz jetonu silinemedi");
      }
      // Jeton başka bir hesaba kayıtlıysa: o hesap hâlâ yetkiliyse kaydına
      // dokunulmaz (jetonu bilen biri başka bir yetkilinin bildirimini
      // kesemesin). Yetkisi olmayan hesabın eski kaydı bildirim almaz; aşağıdaki
      // kayıt onu çağıranın hesabına taşır. Başkasının kaydı burada silinmez.
      const { data: holder, error: holderError } = await supabaseAdmin
        .from("fcm_tokens")
        .select("user_id")
        .eq("token", data.token)
        .neq("user_id", context.userId)
        .maybeSingle();
      if (holderError) throw new Error(holderError.message);
      if (holder) {
        const { isStaffUser } = await import("./staff-push.server");
        const { canTakeOverDeviceToken, DEVICE_HELD_MESSAGE } = await import("./record-finality");
        if (!canTakeOverDeviceToken(await isStaffUser(holder.user_id))) {
          throw new Error(DEVICE_HELD_MESSAGE);
        }
      }

      const { error } = await supabaseAdmin.from("fcm_tokens").upsert(
        {
          user_id: context.userId,
          token: data.token,
          ...(data.deviceId ? { device_id: data.deviceId } : {}),
        },
        { onConflict: "token" },
      );
      if (error) throw new Error(error.message);
      return { ok: true as const };
    }),
  );

const statusSchema = z.object({ deviceId: deviceIdSchema.optional() });

/** Gönderim ayarlı mı ve bu hesabın bildirim alan cihazları. */
export const getStaffPushStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => statusSchema.parse(input ?? {}))
  .handler(async ({ data, context }) =>
    runServerFn(async (): Promise<StaffPushStatus> => {
      const { assertPanelAccess } = await import("./founder.server");
      await assertPanelAccess(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { fcmConfigured } = await import("./fcm.server");

      const { data: rows, error } = await supabaseAdmin
        .from("fcm_tokens")
        .select("id, device_id, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);

      return {
        configured: fcmConfigured(),
        devices: (rows ?? []).map((row) => ({
          id: row.id,
          createdAt: row.created_at,
          isThisDevice: Boolean(data.deviceId && row.device_id === data.deviceId),
        })),
      };
    }),
  );

/** Yalnız çağıranın kendi cihazlarına deneme bildirimi gönderir. */
export const sendStaffTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async (): Promise<StaffTestResult> => {
      const { assertPanelAccess } = await import("./founder.server");
      await assertPanelAccess(context.supabase, context.userId, context.claims as never);
      const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
      await enforceSensitiveRateLimit("staff-push-test", 10, 10 * 60 * 1000);

      const { staffPushMessage } = await import("./staff-push");
      const { sendStaffPush } = await import("./staff-push.server");
      return sendStaffPush([context.userId], {
        ...staffPushMessage("test"),
        collapseKey: `test-${context.userId}`.slice(0, 64),
        urgent: true,
      });
    }),
  );

const removeSchema = z.object({ id: z.string().uuid() });

/** Hesabın kendi bildirim cihazlarından birini kaldırır. */
export const removeStaffDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => removeSchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess } = await import("./founder.server");
      await assertPanelAccess(context.supabase, context.userId, context.claims as never);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("fcm_tokens")
        .delete()
        .eq("id", data.id)
        .eq("user_id", context.userId);
      if (error) throw new Error(error.message);
      return { ok: true as const };
    }),
  );
