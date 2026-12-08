import { MessageCircle, Phone } from "lucide-react";
import { businessToCustomerText, contactLinks, whatsappChatLink } from "@/lib/order-contact";
import { openTelLink, openWhatsAppLink } from "@/lib/open-contact";

/**
 * İşletme panelinde sipariş kartı: müşteriye doğrudan ulaşma. İşletme
 * müşteriyi kendi telefonundan arar ya da WhatsApp'tan yazar; platformun
 * bildirim numarası araya girmez.
 */
export function CustomerContactButtons({
  phone,
  recipientName,
  businessName,
  orderId,
  statusMessages,
}: {
  phone: string;
  recipientName: string | null;
  businessName: string;
  orderId: string;
  /** WhatsApp doğrudan sipariş pilotu: müşteriye kendi WhatsApp'ından durum mesajı. */
  statusMessages?: ReadonlyArray<{ key: string; label: string; text: string }>;
}) {
  const links = contactLinks(
    phone,
    businessToCustomerText({ businessName, recipientName, orderId }),
  );
  if (!links.telHref && !links.whatsappHref) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2" data-testid="customer-contact">
      {links.telHref ? (
        <a
          href={links.telHref}
          onClick={(event) => openTelLink(event, links.telHref!)}
          className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-medium"
        >
          <Phone className="size-3.5" aria-hidden /> Müşteriyi ara
        </a>
      ) : null}
      {links.whatsappHref ? (
        <a
          href={links.whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => openWhatsAppLink(event, links.whatsappHref!)}
          className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
        >
          <MessageCircle className="size-3.5" aria-hidden /> WhatsApp'tan yaz
        </a>
      ) : null}
      {links.whatsappHref && statusMessages?.length ? (
        <div
          className="flex w-full flex-wrap items-center gap-2"
          data-testid="customer-status-messages"
        >
          <span className="text-xs text-muted-foreground">Müşteriye bildir:</span>
          {statusMessages.map((message) => {
            const href = whatsappChatLink(phone, message.text);
            if (!href) return null;
            return (
              <a
                key={message.key}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => openWhatsAppLink(event, href)}
                className="inline-flex items-center gap-1 rounded-full border border-primary/40 px-3 py-1 text-xs font-medium text-primary"
              >
                <MessageCircle className="size-3.5" aria-hidden /> {message.label}
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
