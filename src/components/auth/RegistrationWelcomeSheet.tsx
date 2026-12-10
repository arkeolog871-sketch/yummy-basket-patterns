import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { Drawer } from "vaul";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { registerWithEmailCode } from "@/lib/otp.functions";
import { registerSchema } from "@/lib/otp-schemas";
import {
  hasProfilePhone,
  PROFILE_PHONE_MESSAGE,
  PROFILE_PHONE_REQUIRED,
} from "@/lib/profile-completion";
import { signupErrorMessage } from "@/lib/auth-error";
import { shouldOpenRegistrationWelcome } from "@/lib/registration-welcome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmailTypoHint } from "@/components/auth/EmailTypoHint";
import { EmailCodeLogin } from "@/components/auth/EmailCodeLogin";

/**
 * Her yeni ziyarette anonim kullanıcıyı karşılayan, kapatılabilir native
 * görünümlü alt sayfa. Gezinmeyi engellemez; kayıt ve e-posta doğrulaması
 * isteyen kullanıcı için doğrudan bu alanda tamamlanır.
 */
export function RegistrationWelcomeSheet() {
  const { user, loading: authLoading } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const register = useServerFn(registerWithEmailCode);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  useEffect(() => {
    if (
      shouldOpenRegistrationWelcome({
        authLoading,
        isAuthenticated: Boolean(user),
        pathname,
        dismissed,
      })
    ) {
      setOpen(true);
    }
    if (user) setOpen(false);
  }, [authLoading, user, pathname, dismissed]);

  function close() {
    setOpen(false);
    setDismissed(true);
  }

  function openFullAuth() {
    close();
    void navigate({ to: "/auth", search: { redirect: pathname } });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      if ((PROFILE_PHONE_REQUIRED || phone.trim()) && !hasProfilePhone(phone)) {
        throw new Error(PROFILE_PHONE_MESSAGE);
      }
      const input = {
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim(),
      };
      const checked = registerSchema.safeParse(input);
      if (!checked.success) {
        throw new Error(checked.error.issues[0]?.message ?? "Bilgileri kontrol edin.");
      }
      const result = await register({ data: input });
      if (!result.ok) throw new Error(result.error);
      setPendingEmail(input.email);
      toast.success("Doğrulama kodu e-postanıza gönderildi. Mevcut hesapların şifresi değişmez.");
    } catch (error) {
      toast.error(signupErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setDismissed(true);
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-foreground/35 backdrop-blur-[2px]" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-[28px] border border-border/60 bg-card text-card-foreground shadow-2xl outline-none"
          data-testid="registration-welcome-sheet"
        >
          <Drawer.Handle className="mx-auto mt-3 !h-1.5 !w-11 !shrink-0 !rounded-full !bg-muted-foreground/30" />
          <Drawer.Close asChild>
            <button
              type="button"
              aria-label="Kayıt penceresini kapat"
              title="Kapat"
              className="absolute right-4 top-4 z-10 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground transition hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              data-testid="registration-welcome-close"
            >
              <X className="size-5" />
            </button>
          </Drawer.Close>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 sm:px-6">
            <div className="pr-10 text-center">
              <img
                src="/logo-mark-transparent.png"
                alt=""
                width={48}
                height={48}
                className="mx-auto size-12 object-contain"
              />
              <Drawer.Title className="mt-2 text-2xl font-semibold">
                {pendingEmail ? "E-postanızı doğrulayın" : "Hoş geldiniz"}
              </Drawer.Title>
              <Drawer.Description className="mt-2 text-sm leading-6 text-muted-foreground">
                {pendingEmail
                  ? `${pendingEmail} adresine gelen 6 haneli kodu girin.`
                  : "İşletmeleri ve ürünleri kayıt olmadan görebilirsiniz. Sipariş ve iletişim için hesabınızı oluşturun."}
              </Drawer.Description>
            </div>

            {pendingEmail ? (
              <div className="mt-5">
                <EmailCodeLogin
                  idPrefix="welcome-signup-otp"
                  allowSignUp={false}
                  initialEmail={pendingEmail}
                  startAtCode
                  onVerified={() => {
                    close();
                    toast.success("E-postanız doğrulandı, hoş geldiniz!");
                    // Profil ve ilk kullanım izinleri eksikse mevcut /auth
                    // akışı tamamlar; ardından kişi kaldığı sayfaya döner.
                    void navigate({ to: "/auth", search: { redirect: pathname } });
                  }}
                />
              </div>
            ) : (
              <form onSubmit={(event) => void handleSubmit(event)} className="mt-5 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-full-name">Ad soyad</Label>
                  <Input
                    id="welcome-full-name"
                    name="name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    required
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-phone">
                    {PROFILE_PHONE_REQUIRED ? "Cep telefonu" : "Cep telefonu (isteğe bağlı)"}
                  </Label>
                  <Input
                    id="welcome-phone"
                    name="tel"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="05xx xxx xx xx"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    required={PROFILE_PHONE_REQUIRED}
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-email">E-posta</Label>
                  <Input
                    id="welcome-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    className="rounded-xl"
                  />
                  <EmailTypoHint email={email} onAccept={setEmail} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="welcome-password">Şifre</Label>
                  <Input
                    id="welcome-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    className="rounded-xl"
                  />
                </div>
                <Button
                  type="submit"
                  size="lg"
                  disabled={busy}
                  className="w-full rounded-full"
                  data-testid="registration-welcome-submit"
                >
                  {busy ? "Kaydınız oluşturuluyor…" : "Kayıt ol"}
                </Button>
              </form>
            )}

            <button
              type="button"
              onClick={close}
              className="mt-3 flex min-h-11 w-full items-center justify-center rounded-full text-sm font-medium text-muted-foreground transition hover:text-foreground"
              data-testid="registration-welcome-skip"
            >
              Kayıt olmadan devam et
            </button>
            {!pendingEmail ? (
              <button
                type="button"
                onClick={openFullAuth}
                className="mx-auto flex min-h-9 items-center justify-center text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                Diğer giriş seçenekleri
              </button>
            ) : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
