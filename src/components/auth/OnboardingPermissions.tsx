import { useState } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";

type CardStatus = "idle" | "busy" | "granted" | "denied";

/**
 * Kayıt kapısının son adımı: anasayfaya geçmeden önce konum izni açıkça
 * istenir. Telefon bildirimi artık yok; sipariş bilgilendirmesi WhatsApp'tan
 * gidiyor (ödeme sayfasındaki izin kutusu). İzin reddedilse de "Devam et"
 * her zaman açıktır: işletim sistemi izinlerini zorla kabul ettiremeyiz.
 */
export function OnboardingPermissions({
  onContinue,
}: {
  isBusiness?: boolean;
  onContinue: () => void;
}) {
  const [locationStatus, setLocationStatus] = useState<CardStatus>("idle");

  function requestLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStatus("denied");
      return;
    }
    setLocationStatus("busy");
    navigator.geolocation.getCurrentPosition(
      () => setLocationStatus("granted"),
      () => setLocationStatus("denied"),
      { timeout: 10_000 },
    );
  }

  const label =
    locationStatus === "granted"
      ? "Verildi ✓"
      : locationStatus === "busy"
        ? "Bekleniyor…"
        : "İzin ver";

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-col items-center text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Son adım
        </p>
        <h1 className="mt-1 text-2xl">Konum izni</h1>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">
          Size en yakın işletmeleri gösterebilmemiz için konum iznini açın.
        </p>
      </div>

      <div className="rounded-3xl border border-border/70 bg-card p-4 shadow-card">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-primary">
            <MapPin className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Konum</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Size en yakın işletmeleri gösterelim.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={locationStatus === "granted" ? "secondary" : "outline"}
            className="shrink-0 rounded-full"
            disabled={locationStatus === "busy" || locationStatus === "granted"}
            onClick={requestLocation}
          >
            {label}
          </Button>
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        İzin vermeseniz de devam edebilir, dilediğiniz zaman ayarlardan açabilirsiniz.
      </p>

      <Button type="button" className="w-full rounded-full" size="lg" onClick={onContinue}>
        Devam et
      </Button>
    </div>
  );
}
