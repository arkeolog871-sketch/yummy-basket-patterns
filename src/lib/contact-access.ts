/**
 * İşletmeyi arama ve WhatsApp'tan yazma yalnız giriş yapmış kullanıcıya açık
 * (sahibin kararı, 10 Aralık 2026). Giriş yapmamış ziyaretçide bağlantı hiç
 * oluşturulmaz: tuş arama/WhatsApp yerine kayıt sayfasını açar.
 */
export type ContactTargets = { telHref: string | null; waHref: string | null };

export function contactTargetsFor(
  signedIn: boolean,
  links: { telHref: string; waHref: string | null },
): ContactTargets {
  if (!signedIn) return { telHref: null, waHref: null };
  return { telHref: links.telHref, waHref: links.waHref };
}
