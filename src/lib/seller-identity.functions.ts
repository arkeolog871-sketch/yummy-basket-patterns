import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";
import { normalizeSellerIdentity, sellerIdentitySchema } from "./seller-identity";

const COLUMNS = "legal_entity_type, legal_name, tax_office, tax_no, mersis_no";

async function readIdentity(restaurantId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("restaurants")
    .select(COLUMNS)
    .eq("id", restaurantId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("İşletme bulunamadı");
  return data;
}

async function writeIdentity(
  restaurantId: string,
  input: z.output<typeof sellerIdentitySchema>,
  actor: { userId: string; email: string | null; action: string },
) {
  const values = normalizeSellerIdentity(input);
  const { audited } = await import("./audit.server");
  return audited(
    {
      actorId: actor.userId,
      actorEmail: actor.email,
      action: actor.action,
      entity: "restaurants",
      entityId: restaurantId,
      // Numaralar denetim kaydına yazılmaz, yalnız hangi alanların dolu olduğu.
      detail: {
        type: values.legal_entity_type,
        filled: Object.entries(values)
          .filter(([, value]) => value)
          .map(([key]) => key),
      },
    },
    async () => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin
        .from("restaurants")
        .update(values)
        .eq("id", restaurantId);
      if (error) throw new Error(error.message);
      return { ok: true as const };
    },
  );
}

/** İşletme paneli: kendi resmî bilgileri. */
export const getVendorSellerIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      return readIdentity(restaurantId);
    }),
  );

export const saveVendorSellerIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => sellerIdentitySchema.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertVendor } = await import("./vendor.server");
      const restaurantId = await assertVendor(context.supabase, context.userId);
      return writeIdentity(restaurantId, data, {
        userId: context.userId,
        email: (context.claims as { email?: string } | null)?.email ?? null,
        action: "vendor.seller_identity.update",
      });
    }),
  );

const restaurantInput = z.object({ restaurantId: z.string().uuid() });

/** Kurucu / bölge yöneticisi: işletmenin resmî bilgileri. */
export const getBusinessSellerIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => restaurantInput.parse(input))
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, assertRestaurantInScope } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      await assertRestaurantInScope(access, data.restaurantId);
      return readIdentity(data.restaurantId);
    }),
  );

export const saveBusinessSellerIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ restaurantId: z.string().uuid(), identity: sellerIdentitySchema }).parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertPanelAccess, assertRestaurantInScope } = await import("./founder.server");
      const access = await assertPanelAccess(
        context.supabase,
        context.userId,
        context.claims as never,
      );
      await assertRestaurantInScope(access, data.restaurantId);
      return writeIdentity(data.restaurantId, data.identity, {
        userId: context.userId,
        email: (context.claims as { email?: string } | null)?.email ?? null,
        action: "business.seller_identity.update",
      });
    }),
  );
