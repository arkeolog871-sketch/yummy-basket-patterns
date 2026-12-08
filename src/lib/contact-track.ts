import type { ContactEventKind, ContactEventSource } from "./contact-events";
import { trackContactEvent } from "./contact-events.functions";

/**
 * Yönlendirme dokunuşunu arka planda kaydeder. Beklenmez ve hata vermez:
 * WhatsApp'ın veya aramanın açılması kayda bağlı değildir.
 */
export function trackContact(input: {
  restaurantId: string | null | undefined;
  kind: ContactEventKind;
  source: ContactEventSource;
  items?: { menuItemId: string; quantity: number }[];
}): void {
  if (!input.restaurantId || typeof window === "undefined") return;
  try {
    void trackContactEvent({
      data: {
        restaurantId: input.restaurantId,
        kind: input.kind,
        source: input.source,
        ...(input.items?.length ? { items: input.items.slice(0, 50) } : {}),
      },
    }).catch(() => undefined);
  } catch {
    /* kayıt isteğe bağlı */
  }
}
