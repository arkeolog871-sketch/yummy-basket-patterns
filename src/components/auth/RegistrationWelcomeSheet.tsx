import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { Drawer } from "vaul";
import { useAuth } from "@/hooks/useAuth";
import { shouldOpenRegistrationWelcome } from "@/lib/registration-welcome";
import { Button } from "@/components/ui/button";
import { SocialAccountButtons } from "@/components/auth/SocialAccountButtons";
import { useWelcomeSocialRegistration } from "@/components/auth/useWelcomeSocialRegistration";

/**
 * Her yeni ziyarette anonim kullanıcıyı karşılayan, kapatılabilir native
 * görünümlü alt sayfa. Gezinmeyi engellemez; Google veya Apple ile
 * hesap seçimini mevcut giriş akışları üzerinden başlatır.
 */
export function RegistrationWelcomeSheet() {
  const { user, loading: authLoading } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const social = useWelcomeSocialRegistration(pathname);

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
            <Button
              variant="default"
              type="button"
              aria-label="Kayıt penceresini kapat"
              title="Kapat"
              className="absolute right-4 top-4 z-10 flex size-12 items-center justify-center rounded-full p-0 shadow-md ring-2 ring-background focus-visible:ring-4 focus-visible:ring-ring [&_svg]:size-7"
              data-testid="registration-welcome-close"
            >
              <X strokeWidth={3} />
            </Button>
          </Drawer.Close>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 sm:px-6">
            <div className="text-center">
              <div className="mx-auto flex size-24 items-center justify-center rounded-full border-2 border-primary bg-background shadow-sm">
                <img
                  src="/logo-mark-transparent.png"
                  alt=""
                  width={80}
                  height={80}
                  className="size-20 object-contain"
                />
              </div>
              <Drawer.Title className="mt-2 text-2xl font-semibold">Hoş geldiniz</Drawer.Title>
              <Drawer.Description className="mt-2 text-sm leading-6 text-muted-foreground">
                Google veya Apple hesabınızla kaydolun.
              </Drawer.Description>
            </div>
            <div className="mt-6">
              <SocialAccountButtons
                onGoogle={() => void social.start("google")}
                onApple={() => void social.start("apple")}
                googleBusy={social.googleBusy}
                disabled={social.busy}
                hideApple={social.hideApple}
              />
            </div>
            <Button type="button" variant="ghost" onClick={close} className="mt-3 min-h-11 w-full rounded-full text-muted-foreground" data-testid="registration-welcome-skip">
              Kayıt olmadan devam et
            </Button>
            <Button type="button" variant="link" onClick={openFullAuth} className="mx-auto flex min-h-9 text-xs text-muted-foreground">Zaten hesabım var</Button>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
