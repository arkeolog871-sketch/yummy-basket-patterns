import { useState, type ReactNode } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronRight,
  Globe,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
  Store,
} from "lucide-react";
import { AdMedia } from "@/components/home/AdMedia";
import { ShareSheet } from "@/components/share/ShareSheet";
import { adValidUntilLabel, type AdPageData } from "@/lib/ad-page";
import { isWithinHours } from "@/lib/hours";
import { hasDirections, locationLabel, openDirections, openExternalUrl } from "@/lib/maps";
import { openTelHref, toTelHref, toWhatsAppHref } from "@/lib/phone";
import { openWhatsAppHref } from "@/lib/open-contact";
import { trackContact } from "@/lib/contact-track";
import { PRODUCTION_OAUTH_ORIGIN } from "@/lib/google-oauth";
import { thumbnailUrl } from "@/lib/media-thumbs";

type Action = { key: string; icon: ReactNode; label: string; run: () => void };

function openLink(href: string) {
  if (!openExternalUrl(href)) window.open(href, "_blank", "noopener,noreferrer");
}

/**
 * Reklam sayfasının görünümü. Müşteri sayfası (/reklam/<id>) ve panelin
 * "önizle" penceresi aynı bileşeni kullanır; önizlemede düğmeler çalışmaz.
 * Boş bırakılan düğme gösterilmez.
 */
export function AdPageView({ ad, preview = false }: { ad: AdPageData; preview?: boolean }) {
  const router = useRouter();
  const [shareOpen, setShareOpen] = useState(false);
  const business = ad.business;
  const telHref = toTelHref(ad.phone);
  const waHref = toWhatsAppHref(ad.whatsapp);
  const canDirect = business ? hasDirections(business) : false;
  const until = adValidUntilLabel(ad.end_date);
  // Reklam bir işletmeye bağlıysa "Ara" / "WhatsApp" dokunuşu o işletmenin
  // yönlendirme sayısına yazılır (kurucu raporu).
  const callAd = (href: string) => {
    trackContact({ restaurantId: business?.id, kind: "call", source: "ad_page" });
    openTelHref(href);
  };
  const whatsappAd = (href: string) => {
    trackContact({ restaurantId: business?.id, kind: "whatsapp_chat", source: "ad_page" });
    if (!openWhatsAppHref(href)) openLink(href);
  };
  const guard = (fn: () => void) => () => {
    if (!preview) fn();
  };

  const candidates: Array<Action | null> = [
    telHref
      ? {
          key: "ara",
          icon: <Phone className="size-4" />,
          label: "Ara",
          run: guard(() => callAd(telHref)),
        }
      : null,
    waHref
      ? {
          key: "whatsapp",
          icon: <MessageCircle className="size-4" />,
          label: "WhatsApp",
          run: guard(() => whatsappAd(waHref)),
        }
      : null,
    business && canDirect
      ? {
          key: "yol",
          icon: <MapPin className="size-4" />,
          label: "Yol tarifi",
          run: guard(() => void openDirections(business)),
        }
      : null,
    ad.website
      ? {
          key: "web",
          icon: <Globe className="size-4" />,
          label: "Web sitesi",
          run: guard(() => openLink(ad.website)),
        }
      : null,
  ];
  const actions = candidates.filter((action): action is Action => action !== null);

  const shareUrl = `${PRODUCTION_OAUTH_ORIGIN}/reklam/${ad.id}`;
  const address = business ? business.address?.trim() || locationLabel(business) : null;
  const open = business ? isWithinHours(business) : false;
  const hasBar = Boolean(business) || Boolean(telHref) || Boolean(waHref);

  return (
    <div className={`mx-auto w-full max-w-2xl ${preview ? "pb-4" : "pb-32"}`} data-testid="ad-page">
      {preview ? null : (
        <div className="flex items-center justify-between px-4 pt-4">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) router.history.back();
              else void router.navigate({ to: "/" });
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Geri
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground"
          >
            <Share2 className="size-4" /> Paylaş
          </button>
        </div>
      )}

      <div className={preview ? "" : "px-4 pt-3"}>
        <div className="aspect-video w-full overflow-hidden rounded-3xl bg-muted shadow-lifted">
          <AdMedia src={ad.image_url} className="size-full object-cover" active />
        </div>
      </div>

      <div className={preview ? "pt-4" : "px-4 pt-4"}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full bg-muted px-2 py-0.5 font-semibold uppercase tracking-wide">
            Reklam
          </span>
          {until ? <span>· {until}</span> : null}
        </div>
        <h1 className="mt-2 text-2xl font-semibold leading-tight">{ad.title}</h1>

        {business ? (
          <Link
            to="/restoran/$slug"
            params={{ slug: business.slug }}
            onClick={(event) => {
              if (preview) event.preventDefault();
            }}
            className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
          >
            {business.cover_image_url || business.logo_url ? (
              <img
                src={
                  business.logo_url
                    ? thumbnailUrl(business.logo_url, "logo")
                    : thumbnailUrl(business.cover_image_url as string, "card")
                }
                alt=""
                width={48}
                height={48}
                className="size-12 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted">
                <Store className="size-5" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{business.name}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="truncate">{business.category}</span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 ${open ? "text-success" : ""}`}
                >
                  <span
                    className={`size-1.5 rounded-full ${open ? "bg-success" : "bg-muted-foreground/60"}`}
                  />
                  {open ? "Açık" : "Kapalı"}
                </span>
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ) : null}

        {ad.body.trim() ? (
          <div className="mt-4 whitespace-pre-line text-[15px] leading-relaxed">{ad.body}</div>
        ) : null}

        {actions.length > 0 ? (
          <div className="mt-5 grid grid-cols-2 gap-2">
            {actions.map((action) => (
              <button
                key={action.key}
                type="button"
                data-testid={`ad-action-${action.key}`}
                onClick={action.run}
                className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card px-3 py-3 text-sm font-medium transition hover:bg-muted/60"
              >
                <span className="text-primary">{action.icon}</span> {action.label}
              </button>
            ))}
          </div>
        ) : null}

        {address ? (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
            <MapPin className="mt-0.5 size-3.5 shrink-0" /> {address}
          </p>
        ) : null}
      </div>

      {hasBar && !preview ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto flex max-w-2xl gap-2">
            {business && telHref ? (
              <button
                type="button"
                aria-label="Ara"
                onClick={() => callAd(telHref)}
                className="flex size-12 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary"
              >
                <Phone className="size-5" />
              </button>
            ) : null}
            {business ? (
              <Link
                to="/restoran/$slug"
                params={{ slug: business.slug }}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
              >
                <Store className="size-4" /> İşletmeye git
              </Link>
            ) : telHref ? (
              <button
                type="button"
                onClick={() => callAd(telHref)}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
              >
                <Phone className="size-4" /> Ara
              </button>
            ) : waHref ? (
              <button
                type="button"
                onClick={() => whatsappAd(waHref)}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
              >
                <MessageCircle className="size-4" /> WhatsApp'tan yaz
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {preview ? null : (
        <ShareSheet
          open={shareOpen}
          onOpenChange={setShareOpen}
          payload={{ title: ad.title, text: ad.title, url: shareUrl }}
          previewImage={ad.image_url}
          subtitle={business?.name ?? null}
        />
      )}
    </div>
  );
}
