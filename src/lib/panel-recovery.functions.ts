import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const resetSchema = z.object({
  email: z.string().trim().toLowerCase().email("Geçerli bir e-posta adresi girin").max(255),
});

/** Yönetim paneli "Şifremi unuttum": yalnız panel hesabının kendi adresine bağlantı gider. */
export const requestPanelPasswordReset = createServerFn({ method: "POST" })
  .validator((input: unknown) => resetSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceSensitiveRateLimit } = await import("./rate-limit.server");
    await enforceSensitiveRateLimit("panel-reset", 5, 10 * 60 * 1000);
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const { sendPanelPasswordReset } = await import("./panel-recovery.server");
    return sendPanelPasswordReset(data.email, getRequestHeader("origin"));
  });
