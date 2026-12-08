import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle } from "lucide-react";
import { OtpCodeInput } from "@/components/auth/OtpCodeInput";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isCompleteOtpCode } from "@/lib/otp";
import { formatPhoneDisplay } from "@/lib/phone";
import type { PhoneVerificationPurpose } from "@/lib/phone-verification";
import {
  sendPhoneVerificationCode,
  verifyPhoneVerificationCode,
} from "@/lib/phone-verification.functions";
import { toPublicErrorMessage } from "@/lib/public-error";

const RESEND_SECONDS = 60;

type Props = {
  phone: string;
  purpose: PhoneVerificationPurpose;
  onVerified: () => void;
  idPrefix?: string;
};

/**
 * WhatsApp'a 6 haneli kod gönderip doğrulayan adım. Sipariş penceresinde,
 * işletme paneli kapısında ve başvuru formunda aynı bileşen kullanılır.
 */
export function WhatsAppPhoneVerification({
  phone,
  purpose,
  onVerified,
  idPrefix = "phone",
}: Props) {
  const sendCode = useServerFn(sendPhoneVerificationCode);
  const verifyCode = useServerFn(verifyPhoneVerificationCode);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  // Numara değişirse akış baştan başlar.
  useEffect(() => {
    setSentTo(null);
    setCode("");
    setError(null);
  }, [phone]);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const result = await sendCode({ data: { phone, purpose } });
      setSentTo(result.masked);
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (caught) {
      setError(toPublicErrorMessage(caught, "Kod gönderilemedi."));
    } finally {
      setBusy(false);
    }
  }

  async function verify(value = code) {
    if (!isCompleteOtpCode(value)) return;
    setBusy(true);
    setError(null);
    try {
      await verifyCode({ data: { phone, code: value, purpose } });
      onVerified();
    } catch (caught) {
      setError(toPublicErrorMessage(caught, "Kod doğrulanamadı."));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3" data-testid="whatsapp-phone-verification">
      {!sentTo ? (
        <>
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{formatPhoneDisplay(phone)}</span>{" "}
            numarasına WhatsApp'tan 6 haneli bir kod göndereceğiz.
          </p>
          <Button className="w-full rounded-full" disabled={busy} onClick={send}>
            <MessageCircle className="mr-2 size-4" aria-hidden />
            {busy ? "Gönderiliyor…" : "Kodu WhatsApp'a gönder"}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{sentTo}</span> numarasına WhatsApp'tan
            gelen 6 haneli kodu girin.
          </p>
          <OtpCodeInput
            id={`${idPrefix}-code`}
            value={code}
            disabled={busy}
            autoFocus
            onChange={(next) => {
              setCode(next);
              setError(null);
            }}
            onComplete={(next) => void verify(next)}
          />
          <Button
            className="w-full rounded-full"
            disabled={busy || !isCompleteOtpCode(code)}
            onClick={() => void verify()}
          >
            {busy ? "Doğrulanıyor…" : "Doğrula"}
          </Button>
          <button
            type="button"
            className="w-full text-center text-xs text-muted-foreground underline underline-offset-4 disabled:no-underline disabled:opacity-60"
            disabled={busy || wait > 0}
            onClick={send}
          >
            {wait > 0 ? `Yeni kod için ${wait} sn` : "Kodu tekrar gönder"}
          </button>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const DIALOG_TEXT: Record<"order" | "application", { description: string; footer: string }> = {
  order: {
    description:
      "İlk siparişinizde telefon numaranızı bir kez doğrulamanız gerekiyor. Aynı numarayla sonraki siparişlerde tekrar sorulmaz.",
    footer:
      "WhatsApp'ınız yoksa adres bilgilerinizdeki telefonu WhatsApp kullanan bir cep numarasıyla değiştirin ya da bizi arayın.",
  },
  application: {
    description:
      "Başvuruyu göndermeden önce işletme telefonunun size ait olduğunu doğrulayın. İşletmeniz onaylandığında panelde tekrar sorulmaz.",
    footer:
      "WhatsApp'ınız yoksa formdaki telefonu WhatsApp kullanan bir cep numarasıyla değiştirin.",
  },
};

/** Sipariş ve başvuruda açılan pencere. */
export function PhoneVerificationDialog({
  open,
  phone,
  purpose = "order",
  onOpenChange,
  onVerified,
}: {
  open: boolean;
  phone: string;
  purpose?: "order" | "application";
  onOpenChange: (open: boolean) => void;
  onVerified: () => void;
}) {
  const text = DIALOG_TEXT[purpose];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Telefonunuzu doğrulayın</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>
        <WhatsAppPhoneVerification
          phone={phone}
          purpose={purpose}
          idPrefix={`${purpose}-phone`}
          onVerified={onVerified}
        />
        <p className="text-xs leading-5 text-muted-foreground">{text.footer}</p>
      </DialogContent>
    </Dialog>
  );
}
