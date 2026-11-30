import { useEffect, useState } from "react";
import { Share, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareSheet } from "@/components/share/ShareSheet";
import { appSharePayload } from "@/lib/share";

/** iPhone/iPad (iPadOS kendini Mac gibi tanıtır; dokunmatik noktadan ayrılır). */
function isAppleTouchDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/**
 * Üst menüdeki paylaş düğmesi: uygulamanın kendisini paylaşır. İşletme
 * sayfasındaki paneli (ShareSheet) birebir kullanır; bağlantı akıllı indirme
 * adresi (/uygulama).
 *
 * Önceden bu yerde metin ayarları (T) düğmesi vardı; kullanıcı isteğiyle
 * kaldırıldı. Kaydedilmiş metin tercihleri (useTextPrefs) cihazda geçerli
 * kalmaya devam ediyor.
 */
export function ShareAppButton() {
  const [open, setOpen] = useState(false);
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(isAppleTouchDevice()), []);
  const Icon = apple ? Share : Share2;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="rounded-full"
        aria-label="Uygulamayı paylaş"
        title="Paylaş"
        onClick={() => setOpen(true)}
      >
        <Icon className="size-4" />
      </Button>
      <ShareSheet
        open={open}
        onOpenChange={setOpen}
        payload={appSharePayload()}
        previewImage="/app-icon-192.png"
        subtitle="Uygulamayı arkadaşlarınla paylaş"
      />
    </>
  );
}
