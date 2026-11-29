import { useEffect, useState, type ReactNode } from "react";
import { Drawer } from "vaul";
import { Check, Copy, Link2, Mail, MessageSquareText, MoreHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isAndroidNativeShell, isIosNativeShell } from "@/lib/native-shell";
import { shareTargetUrl, type SharePayload, type ShareTarget } from "@/lib/share";
import {
  FacebookIcon,
  InstagramIcon,
  TelegramIcon,
  WhatsAppIcon,
  XIcon,
} from "@/components/share/BrandIcons";

type NativeShareBridge = {
  shareText?: (subject: string, text: string, targetPackage: string) => void;
};

/**
 * Android WebView, Web Share API'yi (navigator.share) desteklemiyor. Yeni
 * Android sürümleri bunun yerine sistemin kendi paylaşım penceresini açan bir
 * köprü (SilvanNative.shareText) içeriyor; eski kurulumlarda yok, o zaman
 * yalnızca bağlantı tabanlı hedefler (WhatsApp, Telegram…) gösterilir.
 */
function nativeShareBridge(): NativeShareBridge | null {
  if (typeof window === "undefined") return null;
  const native = (window as Window & { SilvanNative?: NativeShareBridge }).SilvanNative;
  return native && typeof native.shareText === "function" ? native : null;
}

function canUseWebShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

function openTarget(url: string) {
  if (!/^https:/i.test(url)) {
    // sms:, mailto: — kabuk (Android/iOS) ya da tarayıcı ilgili uygulamayı açar.
    window.location.href = url;
    return;
  }
  // Android kabuğu dış adresleri yakalayıp ilgili uygulamada (WhatsApp vb.) açar.
  if (isAndroidNativeShell()) {
    window.location.href = url;
    return;
  }
  // "noopener" özelliği verilirse window.open başarıda da null döner; o yüzden
  // ayrı verilip opener elle kesiliyor, null ise (açılır pencere engeli) aynı
  // sekmede açılır. iOS kabuğu adresi sistemde açar ama JS'e hep null döner.
  const opened = window.open(url, "_blank");
  if (opened) {
    opened.opener = null;
    return;
  }
  if (!isIosNativeShell()) window.location.href = url;
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const field = document.createElement("textarea");
      field.value = value;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand("copy");
      field.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

type TargetItem = {
  key: string;
  label: string;
  icon: ReactNode;
  /** Dairenin zemini; tam daire glifi olan markalarda (Telegram, Facebook) beyaz. */
  background: string;
  run: () => void | Promise<void>;
};

export function ShareSheet({
  open,
  onOpenChange,
  payload,
  previewImage,
  subtitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payload: SharePayload;
  previewImage?: string | null | undefined;
  subtitle?: string | null | undefined;
}) {
  const [native, setNative] = useState<NativeShareBridge | null>(null);
  const [webShare, setWebShare] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNative(nativeShareBridge());
    setWebShare(canUseWebShare());
    setCopied(false);
  }, [open]);

  const shareText = `${payload.text}\n${payload.url}`;
  const canSystemShare = Boolean(native?.shareText) || webShare;

  function finish() {
    if (typeof navigator !== "undefined") navigator.vibrate?.(8);
    onOpenChange(false);
  }

  function link(target: ShareTarget) {
    return () => {
      openTarget(shareTargetUrl(target, payload));
      finish();
    };
  }

  async function systemShare(targetPackage = "") {
    if (native?.shareText) {
      native.shareText(payload.title, shareText, targetPackage);
      finish();
      return;
    }
    try {
      await navigator.share({ title: payload.title, text: payload.text, url: payload.url });
      finish();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      toast.error("Paylaşım penceresi açılamadı. Bağlantıyı kopyalayıp paylaşabilirsiniz.");
    }
  }

  /**
   * Instagram'ın web paylaşım adresi yok. Sırayla:
   * 1. Android köprüsü varsa doğrudan Instagram uygulamasına gönderilir.
   * 2. Sistem paylaşım penceresi varsa (iPhone, mobil tarayıcılar) o açılır;
   *    Instagram listede çıkar.
   * 3. İkisi de yoksa (köprüsüz eski Android uygulaması, masaüstü) bağlantı
   *    panoya kopyalanır ve Instagram açılır; hikâyeye/mesaja yapıştırılır.
   *    YAŞANDI: Instagram önceden yalnızca 1–2'de gösteriliyordu; kurulu
   *    Android uygulamasında hiç görünmüyordu.
   */
  async function shareToInstagram() {
    if (canSystemShare) {
      await systemShare("com.instagram.android");
      return;
    }
    const ok = await copyText(shareText);
    if (ok) {
      toast.success("Bağlantı kopyalandı", {
        description: "Instagram'da hikâyeye veya mesaja yapıştırın.",
      });
    }
    openTarget("https://www.instagram.com/");
    finish();
  }

  async function copy() {
    const ok = await copyText(payload.url);
    if (!ok) {
      toast.error("Bağlantı kopyalanamadı.");
      return;
    }
    setCopied(true);
    toast.success("Bağlantı kopyalandı");
    window.setTimeout(() => setCopied(false), 2000);
  }

  const targets: TargetItem[] = [
    {
      key: "whatsapp",
      label: "WhatsApp",
      icon: <WhatsAppIcon className="size-7 text-white" />,
      background: "#25D366",
      run: link("whatsapp"),
    },
    {
      key: "instagram",
      label: "Instagram",
      icon: <InstagramIcon className="size-7 text-white" />,
      background:
        "radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%)",
      run: shareToInstagram,
    },
    {
      key: "telegram",
      label: "Telegram",
      icon: <TelegramIcon className="size-14 text-[#26A5E4]" />,
      background: "#ffffff",
      run: link("telegram"),
    },
    {
      key: "facebook",
      label: "Facebook",
      icon: <FacebookIcon className="size-14 text-[#0866FF]" />,
      background: "#ffffff",
      run: link("facebook"),
    },
    {
      key: "x",
      label: "X",
      icon: <XIcon className="size-6 text-white" />,
      background: "#000000",
      run: link("x"),
    },
    {
      key: "sms",
      label: "Mesajlar",
      icon: <MessageSquareText className="size-7 text-white" />,
      background: "#34C759",
      run: link("sms"),
    },
    {
      key: "email",
      label: "E-posta",
      icon: <Mail className="size-7 text-white" />,
      background: "#5B6B7F",
      run: link("email"),
    },
    {
      key: "copy",
      label: copied ? "Kopyalandı" : "Bağlantıyı kopyala",
      icon: copied ? (
        <Check className="size-6 text-foreground" />
      ) : (
        <Link2 className="size-6 text-foreground" />
      ),
      background: "var(--muted)",
      run: copy,
    },
    ...(canSystemShare
      ? [
          {
            key: "more",
            label: "Diğer",
            icon: <MoreHorizontal className="size-6 text-foreground" />,
            background: "var(--muted)",
            run: () => systemShare(),
          },
        ]
      : []),
  ];

  const displayUrl = payload.url.replace(/^https:\/\//, "");

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-lg flex-col rounded-t-[28px] border border-border/60 bg-card pb-[max(env(safe-area-inset-bottom),20px)] text-card-foreground shadow-2xl outline-none">
          <Drawer.Handle className="mx-auto mt-3 !h-1.5 !w-11 !rounded-full !bg-muted-foreground/30" />

          <div className="flex items-center gap-3 px-5 pt-4">
            {previewImage ? (
              <img
                src={previewImage}
                alt=""
                width={56}
                height={56}
                className="size-14 shrink-0 rounded-2xl border border-border/60 object-cover"
              />
            ) : (
              <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-muted text-lg font-semibold">
                {payload.title.slice(0, 1)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <Drawer.Title className="truncate text-base font-semibold leading-tight">
                {payload.title}
              </Drawer.Title>
              <Drawer.Description className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
                {subtitle?.trim() || "Sayfayı paylaşmak için bir uygulama seçin"}
              </Drawer.Description>
            </div>
            <button
              type="button"
              aria-label="Kapat"
              onClick={() => onOpenChange(false)}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-5 border-t border-border/60" />

          <div
            role="list"
            className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-5 pb-1 pt-5"
          >
            {targets.map((target) => (
              <button
                key={target.key}
                type="button"
                role="listitem"
                onClick={() => void target.run()}
                className="group flex w-[76px] shrink-0 snap-start flex-col items-center gap-2 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className="flex size-14 items-center justify-center overflow-hidden rounded-full shadow-sm ring-1 ring-black/5 transition-transform group-active:scale-90"
                  style={{ background: target.background }}
                >
                  {target.icon}
                </span>
                <span className="line-clamp-2 text-center text-xs font-medium leading-tight">
                  {target.label}
                </span>
              </button>
            ))}
          </div>

          <div className="mx-5 mt-5 flex items-center gap-2 rounded-2xl border border-border/70 bg-muted/50 py-1.5 pl-4 pr-1.5">
            <Link2 className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              {displayUrl}
            </span>
            <Button
              type="button"
              size="sm"
              className="h-9 shrink-0 rounded-xl px-3"
              onClick={() => void copy()}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Kopyalandı" : "Kopyala"}
            </Button>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
