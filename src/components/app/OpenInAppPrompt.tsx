import { useEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { Button } from "@/components/ui/button";
import { isNativeShell } from "@/lib/native-shell";
import {
  detectMobilePlatform,
  OPEN_IN_APP_ATTEMPT_KEY,
  sharedBusinessPath,
  storeUrlFor,
  type MobilePlatform,
} from "@/lib/app-links";

type Target = { path: string; platform: MobilePlatform };

function readTarget(): Target | null {
  if (typeof window === "undefined" || isNativeShell()) return null;
  const path = sharedBusinessPath(
    window.location.pathname,
    window.location.search,
    document.referrer,
    window.location.origin,
  );
  if (!path) return null;
  const platform = detectMobilePlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  return platform ? { path, platform } : null;
}

function alreadyTried(path: string): boolean {
  try {
    return sessionStorage.getItem(OPEN_IN_APP_ATTEMPT_KEY) === path;
  } catch {
    return false;
  }
}

function markTried(path: string) {
  try {
    sessionStorage.setItem(OPEN_IN_APP_ATTEMPT_KEY, path);
  } catch {
    /* gizli sekme */
  }
}

/**
 * Paylaşılan işletme bağlantısı telefonda tarayıcıda açıldığında kişiyi
 * uygulamaya taşır: Android'de uygulama yüklüyse doğrudan işletme sayfası,
 * değilse Google Play; iPhone'da App Store (bkz. app-links.ts).
 *
 * Önce kendiliğinden yönlendirilir. Tarayıcı bunu engellerse (Chrome dış
 * uygulamayı dokunuşsuz açmayabiliyor) ya da kişi mağazadan geri dönerse
 * aynı işi yapan bir düğme gösterilir; aynı oturumda ikinci kez kendiliğinden
 * yönlendirilmez, kişi geri tuşuyla mağazaya hapsolmaz.
 */
export function OpenInAppPrompt() {
  // Adres, kayıt duvarı (HomeAuthGate) /auth'a yönlendirmeden ÖNCE okunur:
  // ref ilk çizimde (efektlerden önce) dolar; ekrana yalnızca efektten
  // sonra çıkar, sunucu çizimiyle uyuşmazlık olmaz.
  const initial = useRef<Target | null | undefined>(undefined);
  if (initial.current === undefined) initial.current = readTarget();

  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const found = initial.current;
    if (!found) return;
    setTarget(found);
    setOpen(true);
    if (alreadyTried(found.path)) return;
    markTried(found.path);
    window.location.href = storeUrlFor(found.platform, found.path);
  }, []);

  if (!target) return null;

  const android = target.platform === "android";

  function openApp() {
    if (!target) return;
    window.location.href = storeUrlFor(target.platform, target.path);
  }

  return (
    <Drawer.Root open={open} onOpenChange={setOpen}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px]" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-[60] mx-auto flex w-full max-w-lg flex-col items-center rounded-t-[28px] border border-border/60 bg-card px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-3 text-center text-card-foreground shadow-2xl outline-none">
          <Drawer.Handle className="!h-1.5 !w-11 !rounded-full !bg-muted-foreground/30" />
          <img
            src="/app-icon-192.png"
            alt=""
            width={72}
            height={72}
            className="mt-5 size-[72px] rounded-[20px] shadow-card"
          />
          <Drawer.Title className="mt-4 text-xl font-semibold">
            Silvan Cebimde uygulamasında açın
          </Drawer.Title>
          <Drawer.Description className="mt-2 text-sm text-muted-foreground">
            {android
              ? "Uygulama yüklüyse bu işletmenin sayfası doğrudan uygulamada açılır. Yüklü değilse Google Play'den indirebilirsiniz."
              : "Uygulamayı App Store'dan indirin; menü, sipariş ve iletişim uygulamada daha hızlı."}
          </Drawer.Description>
          <Button
            type="button"
            className="mt-6 h-12 w-full rounded-full text-base"
            onClick={openApp}
          >
            {android ? "Uygulamada aç" : "App Store'dan indir"}
          </Button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-3 h-11 w-full rounded-full text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            Tarayıcıda devam et
          </button>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
