import { createFileRoute } from "@tanstack/react-router";
import { applySecurityHeaders } from "@/lib/security-wall.server";

function denied(status: number, message: string) {
  return applySecurityHeaders(
    new Response(message, {
      status,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    }),
  );
}

/**
 * Kurucu rehber dosyası (.vcf / .csv). Android uygulamasının WebView'i dosya
 * indirmediği için kurucu panelindeki düğme bu adresi telefonun tarayıcısında
 * açar. Erişim yalnız `createDirectoryDownload`'ın verdiği 10 dakikalık imzalı
 * bağlantıyla; indirme anında kurucu rolü yeniden denetlenir.
 */
export const Route = createFileRoute("/api/public/directory-file")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("t") ?? "";
        const { verifyDirectoryToken, loadContactDirectory } =
          await import("@/lib/contact-directory.server");
        const payload = token.length < 2000 ? verifyDirectoryToken(token) : null;
        if (!payload) {
          return denied(403, "Bağlantının süresi dolmuş. Kurucu panelinden yeniden indirin.");
        }
        const { isOwnerAccount } = await import("@/lib/founder.server");
        if (!(await isOwnerAccount(payload.u))) return denied(403, "Yetkiniz yok.");

        const directory = await loadContactDirectory();
        const { buildCsv, buildVcf } = await import("@/lib/contact-directory");
        const entries =
          payload.a === "businesses"
            ? directory.businesses
            : payload.c
              ? directory.customers.filter((entry) => entry.marketingConsent === true)
              : directory.customers;
        const base =
          payload.a === "businesses" ? "silvan-cebimde-isletmeler" : "silvan-cebimde-musteriler";
        const body =
          payload.f === "vcf" ? buildVcf(entries, payload.a) : buildCsv(entries, payload.a);
        return applySecurityHeaders(
          new Response(body, {
            status: 200,
            headers: {
              "content-type":
                payload.f === "vcf" ? "text/vcard; charset=utf-8" : "text/csv; charset=utf-8",
              "content-disposition": `attachment; filename="${base}.${payload.f}"`,
              "cache-control": "no-store",
              "referrer-policy": "no-referrer",
              "x-robots-tag": "noindex",
            },
          }),
        );
      },
    },
  },
});
