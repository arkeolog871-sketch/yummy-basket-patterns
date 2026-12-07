import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";

const MESSAGE_COLUMNS =
  "id, direction, wa_id, contact_name, body, template_name, status, error, read_at, created_at, order_id";

const waIdSchema = z.string().regex(/^\d{10,15}$/);

async function assertOwner(context: {
  supabase: Parameters<typeof import("./founder.server").assertFounder>[0];
  userId: string;
  claims: unknown;
}) {
  const { assertFounder } = await import("./founder.server");
  await assertFounder(context.supabase, context.userId, context.claims as never);
}

/** Kurulum durumu: hangi gizli ayar eksik, web kancası adresi ne. */
export const getWhatsAppSetup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      await assertOwner(context);
      return {
        accessToken: Boolean(process.env["WHATSAPP_ACCESS_TOKEN"]?.trim()),
        appSecret: Boolean(process.env["WHATSAPP_APP_SECRET"]?.trim()),
        verifyToken: Boolean(process.env["WHATSAPP_VERIFY_TOKEN"]?.trim()),
        webhookUrl: "https://uygulamamcebimde.online/api/public/whatsapp/webhook",
      };
    }),
  );

/** Gelen kutusu: son mesajlardan kişi listesi (en son konuşulan üstte). */
export const listWhatsAppConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      await assertOwner(context);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("whatsapp_messages")
        .select(MESSAGE_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw new Error(error.message);
      const { groupWhatsAppConversations } = await import("./whatsapp");
      return groupWhatsAppConversations(data ?? []);
    }),
  );

/** Bir kişiyle yazışma; açılınca gelen mesajlar okundu sayılır. */
export const getWhatsAppThread = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ waId: waIdSchema }).parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      await assertOwner(context);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await supabaseAdmin
        .from("whatsapp_messages")
        .select(MESSAGE_COLUMNS)
        .eq("wa_id", data.waId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      const messages = [...(rows ?? [])].reverse();

      const unreadIds = messages
        .filter((row) => row.direction === "in" && !row.read_at)
        .map((row) => row.id);
      if (unreadIds.length > 0) {
        await supabaseAdmin
          .from("whatsapp_messages")
          .update({ read_at: new Date().toISOString() })
          .in("id", unreadIds);
      }

      const { canReplyFreely } = await import("./whatsapp");
      const lastInbound = [...messages].reverse().find((row) => row.direction === "in");
      return {
        messages,
        canReply: canReplyFreely(lastInbound?.created_at ?? null),
        lastInboundAt: lastInbound?.created_at ?? null,
      };
    }),
  );

/** Gelen kutusundan cevap. Müşteri son 24 saatte yazmadıysa Meta izin vermez. */
export const sendWhatsAppReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ waId: waIdSchema, body: z.string().trim().min(1).max(4000) }).parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      await assertOwner(context);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: lastInbound } = await supabaseAdmin
        .from("whatsapp_messages")
        .select("created_at")
        .eq("wa_id", data.waId)
        .eq("direction", "in")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { canReplyFreely } = await import("./whatsapp");
      if (!canReplyFreely(lastInbound?.created_at ?? null)) {
        throw new Error(
          "Bu kişi son 24 saatte yazmadığı için WhatsApp serbest mesaja izin vermiyor. Kişi yeniden yazınca cevap verebilirsiniz.",
        );
      }
      const { sendWhatsAppText } = await import("./whatsapp.server");
      const result = await sendWhatsAppText({
        to: data.waId,
        body: data.body,
        sentBy: context.userId,
      });
      if (!result.ok) throw new Error(result.error);
      return { ok: true as const };
    }),
  );
