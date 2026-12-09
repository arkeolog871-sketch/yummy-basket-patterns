/**
 * Yaygın e-posta sağlayıcılarında yazım hatası yakalama ("gmai.com" →
 * "gmail.com"). Hatalı alan adına doğrulama e-postası hiç ulaşmaz ve hesap
 * doğrulanmadan kalır; kayıt formunda öneri gösterilir, engellenmez.
 */
const KNOWN_DOMAINS = [
  "gmail.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "yahoo.com",
  "yandex.com",
  "hotmail.com.tr",
  "outlook.com.tr",
  "windowslive.com",
  "live.com",
  "msn.com",
  "me.com",
] as const;

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = prev[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      // Yan yana iki harfin yer değiştirmesi (gmial) tek hata sayılır.
      const swapped =
        i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? diagonal : Infinity;
      prev[j] = Math.min(above + 1, prev[j - 1]! + 1, diagonal + cost, swapped);
      diagonal = above;
    }
  }
  return prev[b.length]!;
}

/** Alan adı tanınan bir sağlayıcıya çok yakınsa düzeltilmiş adres; değilse null. */
export function suggestEmailCorrection(email: string): string | null {
  const value = email.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return null;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if ((KNOWN_DOMAINS as readonly string[]).includes(domain)) return null;
  let best: { domain: string; score: number } | null = null;
  for (const candidate of KNOWN_DOMAINS) {
    const score = distance(domain, candidate);
    if (score === 0) return null;
    // Kısa adaylar (me.com, msn.com) önerilmez: tek harf farkı başka gerçek
    // bir alan adı olabilir. 9+ harfli adaylarda 2, diğerlerinde 1 harf farkı.
    const limit = candidate.length >= 9 ? 2 : 1;
    if (candidate.length < 6 || score > limit) continue;
    if (!best || score < best.score) best = { domain: candidate, score };
  }
  return best ? `${local}@${best.domain}` : null;
}
