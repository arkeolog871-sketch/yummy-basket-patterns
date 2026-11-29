import { useEffect, useState } from "react";
import { Share, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareSheet } from "@/components/share/ShareSheet";
import { businessShareImage, businessSharePayload, type ShareableBusiness } from "@/lib/share";

/** iPhone/iPad (iPadOS kendini Mac gibi tanıtır; dokunmatik noktadan ayrılır). */
function isAppleTouchDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function ShareBusinessButton({
  business,
  variant = "icon",
  className = "",
}: {
  business: ShareableBusiness;
  variant?: "icon" | "pill";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Kullanıcının alıştığı simge: iOS'ta kutu+ok, diğerlerinde üç düğüm.
  // Sunucu cihazı bilemediği için ilk çizim ortak simgeyle, sonra düzeltilir.
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(isAppleTouchDevice()), []);
  const Icon = apple ? Share : Share2;

  const payload = businessSharePayload(business);

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          aria-label={`${business.name} sayfasını paylaş`}
          title="Paylaş"
          onClick={() => setOpen(true)}
          className={`flex size-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-foreground shadow-card transition hover:bg-muted active:scale-95 ${className}`}
        >
          <Icon className="size-[18px]" strokeWidth={2.2} />
        </button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`rounded-full ${className}`}
          onClick={() => setOpen(true)}
        >
          <Icon className="size-4" /> Paylaş
        </Button>
      )}
      <ShareSheet
        open={open}
        onOpenChange={setOpen}
        payload={payload}
        previewImage={businessShareImage(business)}
        subtitle={business.tagline}
      />
    </>
  );
}
