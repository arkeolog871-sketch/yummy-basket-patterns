import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_SCROLL_ID } from "@/lib/app-scroll";
import { NATIVE_SHELL_ATTRIBUTE } from "@/lib/native-shell";

/** Ekrana bu kadar kala yükleme başlar; kaydıran müşteri boşluk görmesin. */
const AHEAD = "600px 0px";

/**
 * Uygulamada belge değil içerik alanı kayar. Pay (rootMargin) yalnız kayan
 * alan kök verilince işler; yoksa yükleme öğe ekrana girince başlardı.
 * Pencereler (Dialog) içerik alanının dışında çizilir; kendi kayan alanlarını
 * `data-scroll-root` ile bildirir, yoksa uygulamada devamı hiç yüklenmezdi.
 */
function scrollRoot(element: Element): Element | null {
  const own = element.closest("[data-scroll-root]");
  if (own) return own;
  return document.documentElement.hasAttribute(NATIVE_SHELL_ATTRIBUTE)
    ? document.getElementById(APP_SCROLL_ID)
    : null;
}

function observeNear(element: Element, onNear: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    onNear();
    return () => {};
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onNear();
    },
    { root: scrollRoot(element), rootMargin: AHEAD },
  );
  observer.observe(element);
  return () => observer.disconnect();
}

/** İçeriği ekrana yaklaşınca çizer; o ana kadar aynı yükseklikte yer tutar. */
export function LazyMount({ height, children }: { height: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return;
    return observeNear(ref.current, () => setNear(true));
  }, [near]);
  if (near) return <>{children}</>;
  return <div ref={ref} aria-hidden="true" style={{ minHeight: height }} />;
}

/**
 * Listenin sonu yaklaşınca devamını ister. `step` her yüklemede değişmeli
 * (ör. yüklü satır sayısı): kısa sayfada işaret ekranda kalsa da sürer.
 */
export function LoadMore({
  step,
  onMore,
  busy = false,
}: {
  step: number;
  onMore: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    if (busy || !ref.current) return;
    return observeNear(ref.current, () => more.current());
  }, [step, busy]);
  return (
    <div ref={ref} className="py-6 text-center text-sm text-muted-foreground" role="status">
      {busy ? "Devamı yükleniyor…" : ""}
    </div>
  );
}

/** Uzun listeyi parça parça çizer; `resetKey` değişince başa döner. */
export function useIncremental<T>(items: T[], size: number, resetKey: string) {
  const [state, setState] = useState({ key: resetKey, count: size });
  const count = state.key === resetKey ? state.count : size;
  return {
    shown: items.slice(0, count),
    hasMore: count < items.length,
    showMore: () => setState({ key: resetKey, count: count + size }),
  };
}
