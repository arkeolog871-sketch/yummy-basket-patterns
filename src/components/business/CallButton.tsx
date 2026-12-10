import type { MouseEvent } from "react";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/share/BrandIcons";
import { openTelHref, toTelNumber } from "@/lib/phone";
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
        "flex items-center gap-2",
        className,
      )}
    >
        <Button
          asChild
          size="icon"
          className="h-16 w-12 shrink-0 rounded-full shadow-glow [&_svg]:size-7"
        >
          <a
            href={telHref}
            onClick={handleCall}
            className="touch-manipulation"
            aria-label={`${businessName} işletmesini ara`}
            title="İşletmeyi ara"
          >
            <Phone className="size-5" aria-hidden="true" />
          </a>
        </Button>
        {waHref ? (
          <Button
            asChild
            size="icon"
            variant="outline"
            className="h-16 w-12 shrink-0 rounded-full text-whatsapp hover:text-whatsapp [&_svg]:size-7"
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
              title="WhatsApp'tan yaz"
              data-testid="business-whatsapp"
            >
              <WhatsAppIcon className="size-5" />
            </a>
          </Button>
        ) : null}
    </div>
  );
}
