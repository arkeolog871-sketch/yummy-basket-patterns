import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getMyCustomerHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ page: z.number().int().min(0).max(100000) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { readCustomerHistory } = await import("./customer-history.server");
    return readCustomerHistory(context.userId, data.page);
  });
