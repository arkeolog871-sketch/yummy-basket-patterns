import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runServerFn } from "./public-error";

/**
 * Kurucu → Kullanıcılar → Rehber: WhatsApp Business'a aktarılacak işletme ve
 * müşteri numaraları. Yalnız kurucu; tarayıcıda dosyaya çevrilir.
 */
export const getContactDirectory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { loadContactDirectory } = await import("./contact-directory.server");
      return loadContactDirectory();
    }),
  );

/**
 * Uygulamanın içinden (Android WebView dosya indirmiyor) indirme için kısa
 * ömürlü imzalı bağlantı; telefonun tarayıcısında açılır.
 */
export const createDirectoryDownload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        audience: z.enum(["businesses", "customers"]),
        format: z.enum(["vcf", "csv"]),
        onlyConsented: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    runServerFn(async () => {
      const { assertFounder } = await import("./founder.server");
      await assertFounder(context.supabase, context.userId, context.claims as never);
      const { signDirectoryToken } = await import("./contact-directory.server");
      const token = signDirectoryToken({
        u: context.userId,
        a: data.audience,
        f: data.format,
        c: data.onlyConsented,
      });
      return { path: `/api/public/directory-file?t=${encodeURIComponent(token)}` };
    }),
  );
