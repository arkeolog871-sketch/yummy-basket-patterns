import type { MouseEvent } from "react";
import { Phone } from "lucide-react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { contactTargetsFor } from "@/lib/contact-access";
import { rememberPostLoginIntent } from "@/lib/post-login-intent";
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
  const { user } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const telefonNumarasi = toTelNumber(phone);
  if (!telefonNumarasi || !phone) return null;
  // Giriş yapmamış ziyaretçide bağlantı oluşturulmaz; tuşlar kayıt sayfasını açar.
  const { telHref, waHref } = contactTargetsFor(Boolean(user), {
    telHref: `tel:${telefonNumarasi}`,
    waHref: whatsapp
      ? whatsappChatLink(phone, `Merhaba ${businessName}, Silvan Cebimde'den ulaşıyorum.`)
      : null,
  });

  function goToSignUp() {
    rememberPostLoginIntent(pathname);
    void navigate({ to: "/auth", search: { redirect: pathname } });
  }

  if (!telHref) {
    return (
      <div className={cn("flex items-center gap-2", className)}>
        <Button
          type="button"
          size="icon"
          onClick={goToSignUp}
          className="size-[44px] shrink-0 touch-manipulation rounded-full shadow-glow [&_svg]:size-[20px]"
          aria-label={`${businessName} işletmesini aramak için kayıt ol`}
          title="Aramak için kayıt ol"
          data-testid="business-call-signup"
        >
          <Phone className="size-5" aria-hidden="true" />
        </Button>
        {whatsapp ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={goToSignUp}
            className="size-[44px] shrink-0 touch-manipulation rounded-full text-whatsapp hover:text-whatsapp [&_svg]:size-[20px]"
            aria-label={`${businessName} işletmesine WhatsApp'tan yazmak için kayıt ol`}
            title="WhatsApp'tan yazmak için kayıt ol"
            data-testid="business-whatsapp-signup"
          >
            <WhatsAppIcon className="size-5" />
          </Button>
        ) : null}
      </div>
    );
  }
  const callHref = telHref;

  function handleCall(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    trackContact({ restaurantId, kind: "call", source });
    openTelHref(callHref);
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
          className="size-[44px] shrink-0 rounded-full shadow-glow [&_svg]:size-[20px]"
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
            className="size-[44px] shrink-0 rounded-full text-whatsapp hover:text-whatsapp [&_svg]:size-[20px]"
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
