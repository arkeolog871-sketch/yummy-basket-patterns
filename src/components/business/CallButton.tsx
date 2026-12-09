import type { MouseEvent } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPhoneDisplay, openTelHref, toTelNumber } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { whatsappChatLink } from "@/lib/order-contact";
import { openWhatsAppLink } from "@/lib/open-contact";
import { trackContact } from "@/lib/contact-track";
import type { ContactEventSource } from "@/lib/contact-events";

export function CallButton({
  phone,
  businessName,
  className,
  whatsapp = false,
  restaurantId,
  source = "business_page",
}: {
  phone: string | null | undefined;
  businessName: string;
  className?: string;
  /** WhatsApp doğrudan sipariş pilotundaki işletmede WhatsApp kısayolu. */
  whatsapp?: boolean;
  /** Verilirse "Ara" / "WhatsApp" dokunuşları kurucu raporuna kaydedilir. */
  restaurantId?: string;
  /** Dokunuşun kurucu raporunda hangi sayfadan geldiği. */
  source?: ContactEventSource;
}) {
  const telefonNumarasi = toTelNumber(phone);
  if (!telefonNumarasi || !phone) return null;
  const display = formatPhoneDisplay(phone);
  const telHref = `tel:${telefonNumarasi}`;
  const waHref = whatsapp
    ? whatsappChatLink(phone, `Merhaba ${businessName}, Silvan Cebimde'den ulaşıyorum.`)
    : null;

  function handleCall(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    trackContact({ restaurantId, kind: "call", source });
    openTelHref(telHref);
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-3xl border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5",
        className,
      )}
    >
      <a
        href={telHref}
        onClick={handleCall}
        className="min-h-11 min-w-0 touch-manipulation text-foreground no-underline"
        aria-label={`${businessName} numarasını ara: ${display}`}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Telefon
        </p>
        <p className="font-display mt-1 text-[1.75rem] font-bold leading-tight tracking-wide tabular-nums sm:text-4xl">
          {display}
        </p>
      </a>
      <div className="flex shrink-0 gap-2">
        <Button
          asChild
          size="lg"
          className="h-12 min-h-12 shrink-0 rounded-full px-6 text-base shadow-glow"
        >
          <a
            href={telHref}
            onClick={handleCall}
            className="touch-manipulation"
            aria-label={`${businessName} işletmesini ara`}
          >
            <Phone className="size-5" />
            Ara
          </a>
        </Button>
        {waHref ? (
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-12 min-h-12 shrink-0 rounded-full px-5 text-base"
          >
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                trackContact({ restaurantId, kind: "whatsapp_chat", source });
                openWhatsAppLink(event, waHref);
              }}
              className="touch-manipulation"
              aria-label={`${businessName} işletmesine WhatsApp'tan yaz`}
              data-testid="business-whatsapp"
            >
              <MessageCircle className="size-5" />
              WhatsApp
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
