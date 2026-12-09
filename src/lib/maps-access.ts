/**
 * Google Maps tarayıcı anahtarı yalnız kurucunun kaydettiği HTTP referrer
 * kurallarından biriyle eşleşen sayfaya verilir. Kurallar Google Cloud'daki
 * `https://ornek.com/*` ve `https://*.ornek.com/*` biçimini kullanır.
 */
export function isMapsReferrerAllowed(
  referrer: string | null | undefined,
  allowedReferrers: string | null | undefined,
): boolean {
  if (!referrer || !allowedReferrers?.trim()) return false;

  let requested: URL;
  try {
    requested = new URL(referrer);
  } catch {
    return false;
  }
  if (requested.protocol !== "https:" && requested.protocol !== "http:") return false;

  return allowedReferrers.split(/[\s,]+/).some((candidate) => {
    if (!candidate) return false;
    try {
      // URL sınıfı `*.` alan adını kabul etmez; yalnız ayrıştırma için geçici
      // bir alt alan adı kullanılır. Joker yalnız en soldaki etikette olabilir.
      const wildcard = candidate.includes("://*.");
      if ((candidate.match(/\*/g) ?? []).length > (wildcard ? 2 : 1)) return false;
      const rule = new URL(candidate.replace("://*.", "://wildcard."));
      if (rule.protocol !== requested.protocol || rule.port !== requested.port) return false;

      const ruleHost = rule.hostname.toLowerCase();
      const requestedHost = requested.hostname.toLowerCase();
      const baseHost = wildcard ? ruleHost.replace(/^wildcard\./, "") : ruleHost;
      if (!baseHost || baseHost.includes("*")) return false;
      if (wildcard) {
        if (requestedHost !== baseHost && !requestedHost.endsWith(`.${baseHost}`)) return false;
      } else if (requestedHost !== ruleHost) {
        return false;
      }

      if (rule.pathname.endsWith("*")) {
        return requested.pathname.startsWith(rule.pathname.slice(0, -1));
      }
      return requested.pathname === rule.pathname;
    } catch {
      return false;
    }
  });
}
