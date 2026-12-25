import { LEGAL_DOCUMENTS } from "./legal";

export const SITE_ORIGIN = "https://uygulamamcebimde.online";

export type SitemapEntry = { path: string; lastmod?: string | null };

/** Arama motorlarına açık sabit sayfalar (giriş, sepet, panel gibi sayfalar hariç). */
export function staticSitemapEntries(): SitemapEntry[] {
  const legal = Object.values(LEGAL_DOCUMENTS).map((doc) => doc.path);
  return ["/", "/restoranlar", "/isletme-basvuru", "/uygulama", ...legal].map((path) => ({ path }));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildSitemapXml(entries: SitemapEntry[]): string {
  const seen = new Set<string>();
  const urls = entries
    .filter((entry) => {
      if (seen.has(entry.path)) return false;
      seen.add(entry.path);
      return true;
    })
    .map((entry) => {
      const lastmod = entry.lastmod ? new Date(entry.lastmod) : null;
      const lastmodTag =
        lastmod && !Number.isNaN(lastmod.getTime())
          ? `<lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>`
          : "";
      return `<url><loc>${escapeXml(SITE_ORIGIN + entry.path)}</loc>${lastmodTag}</url>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

/** Yayındaki işletme sayfaları: slug'ı olanlar, adres güvenli biçimde kodlanır. */
export function businessSitemapEntries(
  rows: { slug: string | null; updated_at: string | null }[],
): SitemapEntry[] {
  return rows
    .filter((row): row is { slug: string; updated_at: string | null } => Boolean(row.slug))
    .map((row) => ({
      path: `/restoran/${encodeURIComponent(row.slug)}`,
      lastmod: row.updated_at,
    }));
}
