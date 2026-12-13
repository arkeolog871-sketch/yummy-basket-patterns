import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, BellRing, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { toPublicErrorMessage } from "@/lib/public-error";
import {
  androidPendingToken,
  hasIosPushPlugin,
  nativePushAvailable,
  obtainNativePushToken,
  readOrCreateDeviceId,
} from "@/lib/native-push";
import {
  getStaffPushStatus,
  registerStaffDevice,
  removeStaffDevice,
  sendStaffTestPush,
} from "@/lib/staff-push.functions";

const ENABLED_KEY = "silvan.staffpush.enabled";

function markEnabled(value: boolean) {
  try {
    if (value) window.localStorage.setItem(ENABLED_KEY, "1");
    else window.localStorage.removeItem(ENABLED_KEY);
  } catch {
    // depolama kapalıysa yalnız otomatik tazeleme çalışmaz
  }
}

function wasEnabled(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Bildirimi açmış yetkilinin cihaz jetonunu panel her açıldığında sessizce
 * tazeler (jeton zamanla değişebilir). İzin istemez; yalnız daha önce bu
 * cihazda "bildirimleri aç" denmişse çalışır.
 */
export function StaffPushRefresher() {
  const register = useServerFn(registerStaffDevice);
  useEffect(() => {
    if (!wasEnabled()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const android = androidPendingToken();
      const tokenPromise = android
        ? Promise.resolve(android)
        : hasIosPushPlugin()
          ? obtainNativePushToken(15_000).then((result) => result.token)
          : Promise.resolve(null);
      void tokenPromise.then((token) => {
        if (cancelled || !token) return;
        const deviceId = readOrCreateDeviceId();
        void register({ data: { token, ...(deviceId ? { deviceId } : {}) } }).catch(() => {});
      });
    }, 2_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [register]);
  return null;
}

/**
 * Yetkili bildirimleri kartı: bu telefonda aç, deneme gönder, cihazları gör.
 * Yalnız kurucu ve bölge yöneticisi görür (sunucu da her işlemde denetler).
 */
export function StaffNotificationsCard({ compact = false }: { compact?: boolean }) {
  const queryClient = useQueryClient();
  const fetchStatus = useServerFn(getStaffPushStatus);
  const register = useServerFn(registerStaffDevice);
  const sendTest = useServerFn(sendStaffTestPush);
  const removeDevice = useServerFn(removeStaffDevice);
  const [busy, setBusy] = useState<"enable" | "test" | null>(null);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    setAvailable(nativePushAvailable());
  }, []);

  // Cihaz kimliği tarayıcı deposundan okunur; ilk çizimden sonra (sunucu
  // HTML'iyle uyuşmazlık olmasın diye).
  const [deviceId, setDeviceId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setDeviceId(readOrCreateDeviceId());
  }, []);
  const status = useQuery({
    queryKey: ["staff-push-status", deviceId],
    enabled: deviceId !== undefined,
    queryFn: () => fetchStatus({ data: deviceId ? { deviceId } : {} }),
  });
  const devices = status.data?.devices ?? [];
  const thisDeviceOn = devices.some((device) => device.isThisDevice);

  async function enable() {
    setBusy("enable");
    try {
      const { token, denied } = await obtainNativePushToken();
      if (denied) {
        toast.error(
          "Bildirim izni kapalı. Telefonun Ayarlar > Bildirimler bölümünden Silvan Cebimde için açın.",
        );
        return;
      }
      if (!token) {
        toast.error("Telefon bildirim kaydını veremedi. Uygulamayı kapatıp açın, tekrar deneyin.");
        return;
      }
      await register({ data: { token, ...(deviceId ? { deviceId } : {}) } });
      markEnabled(true);
      toast.success("Bu telefonda bildirimler açıldı.");
      await queryClient.invalidateQueries({ queryKey: ["staff-push-status"] });
    } catch (error) {
      toast.error(toPublicErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    try {
      const result = await sendTest();
      if (result.unconfigured) {
        toast.error("Sunucuda Firebase anahtarı tanımlı değil; bildirim gönderilemiyor.");
      } else if (result.devices === 0) {
        toast.error("Kayıtlı cihaz yok. Önce bu telefonda bildirimleri açın.");
      } else if (result.sent > 0) {
        toast.success(`Deneme bildirimi gönderildi (${result.sent} cihaz).`);
      } else {
        toast.error(
          `Bildirim gönderilemedi${result.codes.length ? ` (${result.codes.join(", ")})` : ""}.`,
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["staff-push-status"] });
    } catch (error) {
      toast.error(toPublicErrorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string, isThisDevice: boolean) {
    try {
      await removeDevice({ data: { id } });
      if (isThisDevice) markEnabled(false);
      await queryClient.invalidateQueries({ queryKey: ["staff-push-status"] });
    } catch (error) {
      toast.error(toPublicErrorMessage(error));
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-5" data-testid="staff-notifications">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <BellRing className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Bildirimler</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Yeni işletme başvurusu ve hesap silme talebi geldiğinde telefonunuza anında bildirim
            gelir. Yalnız yetkililer alır; müşteri ve işletmelere bildirim gönderilmez.
          </p>
        </div>
      </div>

      {status.data && !status.data.configured ? (
        <p className="mt-4 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          Sunucuda Firebase anahtarı (FIREBASE_SERVICE_ACCOUNT_JSON) tanımlı değil. Anahtar eklenene
          kadar bildirim gönderilemez.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {available ? (
          <Button
            className="rounded-full"
            onClick={() => void enable()}
            disabled={busy !== null}
            variant={thisDeviceOn ? "outline" : "default"}
          >
            <Bell className="mr-2 size-4" />
            {busy === "enable"
              ? "Açılıyor…"
              : thisDeviceOn
                ? "Bu telefonda açık (yenile)"
                : "Bu telefonda bildirimleri aç"}
          </Button>
        ) : null}
        <Button
          className="rounded-full"
          variant="outline"
          onClick={() => void test()}
          disabled={busy !== null || devices.length === 0}
        >
          {busy === "test" ? "Gönderiliyor…" : "Deneme bildirimi gönder"}
        </Button>
      </div>

      {!available ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Bildirimi açmak için paneli telefondaki Silvan Cebimde uygulamasından açın (tarayıcıda
          çalışmaz).
        </p>
      ) : null}

      {!compact || devices.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Bildirim alan cihazlarınız</h3>
          {status.isPending ? (
            <p className="mt-2 text-sm text-muted-foreground">Yükleniyor…</p>
          ) : devices.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Henüz cihaz yok.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {devices.map((device) => (
                <li
                  key={device.id}
                  className="flex items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <span className="flex min-w-0 items-center gap-2 text-sm">
                    <Smartphone className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">
                      {device.isThisDevice ? "Bu telefon" : "Telefon"} ·{" "}
                      {formatDateTime(device.createdAt)}
                    </span>
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Cihazı kaldır"
                    onClick={() => void remove(device.id, device.isThisDevice)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
