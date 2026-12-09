import { createFileRoute } from "@tanstack/react-router";
import { applySecurityHeaders } from "@/lib/security-wall.server";
import { buildSitemapXml, businessSitemapEntries, staticSitemapEntries } from "@/lib/sitemap";

const HEADERS = {
  "Content-Type": "application/xml; charset=utf-8",
  "Cache-Control": "public, max-age=3600",
  "X-Content-Type-Options": "nosniff",
};

/** `/sitemap.xml` — arama motorları için sabit sayfalar ve yayındaki işletmeler. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries = staticSitemapEntries();
        try {
          const { createPublicClient } = await import("@/lib/catalog.server");
          const { data, error } = await createPublicClient()
            .from("restaurants")
            .select("slug, updated_at")
            .eq("is_active", true)
            .limit(5000);
          if (error) console.error("[sitemap]", error.message);
          entries.push(...businessSitemapEntries(data ?? []));
        } catch {
          console.error("[sitemap] işletmeler alınamadı");
        }
        return applySecurityHeaders(
          new Response(buildSitemapXml(entries), { status: 200, headers: HEADERS }),
        );
      },
    },
  },
});
