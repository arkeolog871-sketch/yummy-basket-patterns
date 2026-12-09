import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { completeProfile } from "@/lib/profile.functions";
import { hasCompleteFullName } from "@/lib/name-validation";
import {
  hasProfilePhone,
  PROFILE_PHONE_MESSAGE,
  PROFILE_PHONE_REQUIRED,
} from "@/lib/profile-completion";
import { toPublicErrorMessage } from "@/lib/public-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ProfileGateData = {
  full_name: string | null;
  phone: string | null;
  phone_suggestion?: string | null;
};

/**
 * Giriş sonrası zorunlu profil tamamlama: eksik olan ad soyad ve/veya cep
 * telefonu istenir. /auth akışı ve FullNameGate aynı formu kullanır; yeni bir
 * giriş noktası eklendiğinde boşluk kalmasın.
 */
export function ProfileCompletionForm({
  userId,
  profile,
  idPrefix = "complete",
}: {
  userId: string;
  profile: ProfileGateData | null | undefined;
  idPrefix?: string;
}) {
  const queryClient = useQueryClient();
  const save = useServerFn(completeProfile);
  const needsName = !hasCompleteFullName(profile?.full_name);
  const needsPhone = PROFILE_PHONE_REQUIRED && !hasProfilePhone(profile?.phone);
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(
    profile?.phone ||
      (hasProfilePhone(profile?.phone_suggestion) ? (profile?.phone_suggestion ?? "") : ""),
  );
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    if (needsName) {
      if (trimmedName.length < 2) {
        toast.error("Ad soyad girin.");
        return;
      }
      // Sunucu tek kelimeyi reddediyor; ağ turu beklemeden net mesaj.
      if (!trimmedName.includes(" ")) {
        toast.error('Ad ve soyadınızı birlikte yazın (ör. "Ahmet Yılmaz").');
        return;
      }
    }
    if (needsPhone && !hasProfilePhone(trimmedPhone)) {
      toast.error(PROFILE_PHONE_MESSAGE);
      return;
    }
    setBusy(true);
    try {
      await save({
        data: {
          ...(needsName ? { full_name: trimmedName } : {}),
          ...(needsPhone ? { phone: trimmedPhone } : {}),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["my-profile-gate", userId] });
    } catch (error) {
      toast.error(toPublicErrorMessage(error, "Bilgiler kaydedilemedi."));
    } finally {
      setBusy(false);
    }
  }

  const missing =
    needsName && needsPhone
      ? "ad soyadınızı ve cep telefonunuzu"
      : needsName
        ? "ad soyadınızı"
        : "cep telefonunuzu";

  return (
    <div
      className="space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6"
      data-testid="profile-completion"
    >
      <p className="text-sm text-muted-foreground">
        Hesabınızı tamamlamak için <strong>{missing}</strong> girin. Sipariş ve teslimat için
        gereklidir; bir kez sorulur.
      </p>
      <form onSubmit={(event) => void submit(event)} className="space-y-3">
        {needsName ? (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-full-name`}>Ad soyad</Label>
            <Input
              id={`${idPrefix}-full-name`}
              autoComplete="name"
              placeholder="Ad Soyad (ör. Ahmet Yılmaz)"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
              autoFocus
              className="rounded-xl"
            />
          </div>
        ) : null}
        {needsPhone ? (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-phone`}>Cep telefonu</Label>
            <Input
              id={`${idPrefix}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="05xx xxx xx xx"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
              autoFocus={!needsName}
              className="rounded-xl"
            />
            <p className="text-xs text-muted-foreground">
              WhatsApp kullandığınız numara; siparişleriniz işletmeye WhatsApp'tan gider.
            </p>
          </div>
        ) : null}
        <Button type="submit" disabled={busy} className="w-full rounded-full" size="lg">
          {busy ? "Kaydediliyor…" : "Devam et"}
        </Button>
      </form>
    </div>
  );
}
