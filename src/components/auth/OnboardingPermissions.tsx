import { useEffect, useState } from "react";
import { Bell, MapPin } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { readOrCreateDeviceId } from "@/hooks/useFcmTokenBridge";
import { getMyPushRegistrationStatus, saveFcmToken } from "@/lib/push.functions";
import {
  hasNativeIosPush,
  requestNativeIosNotificationPermission,
  keepWaitingForIosToken,
  waitForNativeIosToken,
} from "@/lib/ios-native-push";
import { isNativeApp } from "@/lib/native-notify";
import { writePushPromptState } from "@/lib/push-prompt-storage";
import { reportAppError } from "@/lib/errors.functions";

type CardStatus = "idle" | "busy" | "granted" | "denied";

/**
 * Kayıt kapısının son adımı: anasayfaya geçmeden önce bildirim ve konum
 * izinleri tek ekranda, açıkça istenir. Burada verilen bildirim kararı
 * push-prompt-storage'a yazılır — PushPermissionPrompt (girişten bir süre
 * sonra çıkan kayan kart) aynı anahtarı okur, bu yüzden aynı şeyi iki kez
 * sormaz. İzin reddedilse de "Devam et" her zaman açıktır: işletim sistemi
 * izinlerini zorla kabul ettiremeyiz (Apple/Google incelemesi bunu reddeder).
 */
export function OnboardingPermissions({
  isBusiness,
  onContinue,
}: {
  isBusiness: boolean;
  onContinue: () => void;
}) {
  const { user } = useAuth();
  const web = usePushNotifications();
  const checkStatus = useServerFn(getMyPushRegistrationStatus);
  const saveToken = useServerFn(saveFcmToken);
  const reportError = useServerFn(reportAppError);

  const [notifStatus, setNotifStatus] = useState<CardStatus>("idle");
  const [locationStatus, setLocationStatus] = useState<CardStatus>("idle");

  // Bu hesapta zaten kayıtlı bir bildirim cihazı varsa (ör. daha önce kayan
  // karttan izin verilmiş) kartı baştan "Verildi" göster — aynı şeyi tekrar
  // sormaya gerek yok.
  useEffect(() => {
    let cancelled = false;
    void checkStatus()
      .then((status) => {
        if (!cancelled && status.hasDevice) setNotifStatus("granted");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [checkStatus]);

  useEffect(() => {
    if (!isNativeApp() && web.status === "enabled" && notifStatus === "busy") {
      setNotifStatus("granted");
      if (user) writePushPromptState(user.id, "registered");
    }
  }, [web.status, notifStatus, user]);

  async function requestNotifications() {
    if (!user) return;
    setNotifStatus("busy");
    try {
      if (hasNativeIosPush()) {
        const granted = await requestNativeIosNotificationPermission();
        if (!granted) {
          writePushPromptState(user.id, "declined");
          setNotifStatus("denied");
          return;
        }
        const deviceId = readOrCreateDeviceId();
        const register = (token: string) =>
          saveToken({ data: { token, ...(deviceId ? { deviceId } : {}) } });
        const token = await waitForNativeIosToken();
        if (!token) {
          // İzin verildi; Apple kaydı uzun sürüyor. Kullanıcıya "reddedildi"
          // denmez, anahtar arka planda beklenip gelince kaydedilir.
          keepWaitingForIosToken(register, () => {
            void reportError({
              data: {
                message: "[ios-push] izin verildi ama bildirim anahtarı 3 dakikada da gelmedi",
                path: "onboarding-permissions",
              },
            }).catch(() => undefined);
          });
          writePushPromptState(user.id, "registered");
          setNotifStatus("granted");
          return;
        }
        await register(token);
        writePushPromptState(user.id, "registered");
        setNotifStatus("granted");
        return;
      }
      if (isNativeApp()) {
        const pending = (window as Window & { __fcmTokenPending?: string | null })
          .__fcmTokenPending;
        if (pending) {
          const deviceId = readOrCreateDeviceId();
          await saveToken({ data: { token: pending, ...(deviceId ? { deviceId } : {}) } });
          writePushPromptState(user.id, "registered");
          setNotifStatus("granted");
          return;
        }
        // Native köprü jetonu henüz vermedi; PushPermissionPrompt birkaç
        // saniye sonra tekrar dener, burada kullanıcıyı bekletmiyoruz.
        setNotifStatus("idle");
        return;
      }
      // Web: sonucu yukarıdaki effect, web.status "enabled" olunca yakalar.
      await web.enable();
    } catch (error) {
      void reportError({
        data: {
          message: `[onboarding-permissions] bildirim izni başarısız: ${
            error instanceof Error ? error.message : String(error)
          }`.slice(0, 1_000),
          path: "onboarding-permissions",
        },
      }).catch(() => undefined);
      setNotifStatus("denied");
    }
  }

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

  function cardButtonLabel(status: CardStatus) {
    if (status === "granted") return "Verildi ✓";
    if (status === "busy") return "Bekleniyor…";
    return "İzin ver";
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-col items-center text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Son adım
        </p>
        <h1 className="mt-1 text-2xl">İzinler</h1>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">
          Uygulamayı en iyi şekilde kullanmak için bu iki izni açın.
        </p>
      </div>

      <div className="rounded-3xl border border-border/70 bg-card p-4 shadow-card">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-primary">
            <Bell className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Bildirimler</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isBusiness
                ? "Yeni siparişleri anında görün."
                : "Sipariş durumu ve kampanyalardan haberdar olun."}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={notifStatus === "granted" ? "secondary" : "outline"}
            className="shrink-0 rounded-full"
            disabled={notifStatus === "busy" || notifStatus === "granted"}
            onClick={() => void requestNotifications()}
          >
            {cardButtonLabel(notifStatus)}
          </Button>
        </div>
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
            {cardButtonLabel(locationStatus)}
          </Button>
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        İzin vermeseniz de devam edebilir, dilediğiniz zaman ayarlardan açabilirsiniz.
      </p>

      <Button
        type="button"
        className="w-full rounded-full"
        size="lg"
        onClick={() => {
          // Kart hiç dokunulmadan geçildiyse (ne izin verildi ne reddedildi)
          // "reddedildi" olarak işaretlenir: aksi halde anasayfaya varır
          // varmaz kayan kart aynı isteği saniyeler içinde tekrar sorardı.
          if (notifStatus === "idle" && user) writePushPromptState(user.id, "declined");
          onContinue();
        }}
      >
        Devam et
      </Button>
    </div>
  );
}
