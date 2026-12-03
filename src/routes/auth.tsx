import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAccess } from "@/hooks/useAccess";
import { useServerFn } from "@tanstack/react-start";
import { registerWithEmailCode } from "@/lib/otp.functions";
import { getMyProfile, completeFullName } from "@/lib/profile.functions";
import { reportAppError } from "@/lib/errors.functions";
import { humanizeAuthError, signupErrorMessage } from "@/lib/auth-error";
import { registerSchema } from "@/lib/otp-schemas";
import { toPublicErrorMessage } from "@/lib/public-error";
import { EmailCodeLogin } from "@/components/auth/EmailCodeLogin";
import { VendorPhoneLogin } from "@/components/auth/VendorPhoneLogin";
import {
  completeGoogleOAuthFromCallback,
  GOOGLE_OAUTH_RETURN_PATH_KEY,
  humanizeOAuthError,
  isGoogleOAuthCallbackParams,
  isInAppBrowser,
  isOrphanedAndroidOAuthBrowser,
  readGoogleOAuthPkce,
  returnToAndroidApp,
  startGoogleOAuth,
  stripOAuthCallbackFromUrl,
} from "@/lib/google-oauth";
import { useNativeGoogleSignIn } from "@/hooks/useNativeGoogleSignIn";
import { isAndroidNativeShell } from "@/lib/native-shell";
import { hasCompleteFullName } from "@/lib/name-validation";
import {
  hasNativeIosAuth,
  isIosNativeApp,
  signInWithNativeIosApple,
  signInWithNativeIosGoogle,
} from "@/lib/ios-native-auth";
import {
  APPLE_OAUTH_RETURN_PATH_KEY,
  completeAppleOAuthFromCallback,
  humanizeOAuthError as humanizeAppleOAuthError,
  isAppleOAuthCallbackParams,
  isOrphanedAndroidAppleOAuthBrowser,
  returnToAndroidApp as returnToAndroidAppApple,
  startAppleOAuth,
} from "@/lib/apple-oauth";
import {
  clearPostLoginIntent,
  readPostLoginIntent,
  resolvePostLoginTarget,
} from "@/lib/post-login-intent";
import { OnboardingPermissions } from "@/components/auth/OnboardingPermissions";
import {
  hasSeenOnboardingPermissions,
  markOnboardingPermissionsSeen,
} from "@/lib/onboarding-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AuthSearch = {
  redirect?: string;
  error?: string;
  error_description?: string;
  code?: string;
  state?: string;
};

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): AuthSearch => {
    const next: AuthSearch = {};
    if (typeof search["redirect"] === "string" && search["redirect"])
      next.redirect = search["redirect"];
    if (typeof search["error"] === "string" && search["error"]) next.error = search["error"];
    if (typeof search["error_description"] === "string" && search["error_description"]) {
      next.error_description = search["error_description"];
    }
    if (typeof search["code"] === "string" && search["code"]) next.code = search["code"];
    if (typeof search["state"] === "string" && search["state"]) next.state = search["state"];
    return next;
  },
  head: () => ({
    meta: [
      { title: "Giriş yap veya kayıt ol — SİLVAN CEBİMDE" },
      {
        name: "description",
        content:
          "SİLVAN CEBİMDE hesabınıza giriş yapın veya saniyeler içinde yeni hesap oluşturun.",
      },
      { property: "og:title", content: "Giriş yap veya kayıt ol — SİLVAN CEBİMDE" },
      { property: "og:description", content: "Hesabınıza giriş yapın ve siparişinizi tamamlayın." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const {
    redirect,
    error: oauthError,
    error_description: oauthErrorDescription,
  } = Route.useSearch();
  const { user } = useAuth();
  const access = useAccess();
  const navigate = useNavigate();
  const register = useServerFn(registerWithEmailCode);
  const reportError = useServerFn(reportAppError);
  const fetchProfile = useServerFn(getMyProfile);
  const saveFullName = useServerFn(completeFullName);
  const queryClient = useQueryClient();

  /**
   * Giriş ekranında ham hata metni gösterilmez: Apple incelemesinde
   * "AuthorizationError error 1000" gibi bir dize kullanıcıya çıkıyordu.
   * Teknik ayrıntı sistem hata kaydına gider, kullanıcı sade mesaj görür.
   */
  function reportSignInFailure(scope: string, error: unknown, userMessage: string) {
    const detail = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    void reportError({
      data: {
        message: `${scope}: ${detail}`.slice(0, 1_000),
        ...(stack ? { stack: stack.slice(0, 8_000) } : {}),
        path: "/auth",
      },
    }).catch(() => undefined);
    toast.error(userMessage);
  }
  const [portal, setPortal] = useState<"customer" | "vendor">("customer");
  // Bu sayfa artık yalnızca bir seçenek değil, kayıt olmamış herkesin ilk
  // karşılaştığı kapı (bkz. HomeAuthGate): varsayılan sekme "Kayıt ol".
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [method, setMethod] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  // Apple'ın Android için native bir giriş SDK'sı yok; Android uygulamasında
  // tarayıcı tabanlı akış güvenilir uygulamaya dönemiyor. Apple'ın kendi App
  // Store incelemesi (Guideline 4.8) dışında bir gereksinim olmadığı için
  // burada hiç göstermiyoruz — iOS/web'de aynen kalıyor.
  //
  // YAŞANDI: bu bayrak `nativeOAuthBridge()` (yalnızca Google Credential
  // Manager köprüsünün — `openOAuth` metodunun — var olup olmadığına bakan,
  // dar kapsamlı bir kontrol) ile hesaplanıyordu. Köprüde henüz bu metot
  // olmayan (daha eski) bir Android kurulumunda `nativeOAuthBridge()` null
  // dönüyor, bayrak yanlışlıkla false kalıyor ve Apple düğmesi — asıl
  // amacın tam tersine — Android uygulamasında da görünüyordu. Artık genel
  // "Android sarmalayıcısının içinde miyiz" kontrolü (`isAndroidNativeShell`,
  // yalnızca `window.SilvanNative`'in var olup olmadığına bakar) kullanılıyor.
  //
  // Sunucu bu köprüyü göremediği için ilk render'da mutlaka false olmalı.
  // Değeri useState başlatıcısında okumak, uygulama içinde sunucunun bastığı
  // Apple düğmesinin istemcide hiç basılmaması demekti; React bunu hydration
  // uyuşmazlığı sayıp (#418) giriş sayfasının ağacını atıp yeniden kuruyordu.
  // Gerçek değer bağlanmadan sonra yazılıyor.
  const [isAndroidNativeApp, setIsAndroidNativeApp] = useState(false);
  /**
   * iOS uygulamasında giriş tamamen uygulama içinde tamamlanıyor; tarayıcıyla
   * ilgili yönlendirmeler orada hem yanlış hem zararlı. Apple sürümü "giriş
   * için varsayılan tarayıcıya çıkarılıyor" diye reddetti; inceleyene giriş
   * ekranında "Safari ile en iyi sonucu verir" yazan bir metin göstermek, tam
   * da düzelttiğimiz kusuru işaret etmek olurdu. Aynı hydration kuralı burada
   * da geçerli: değer ilk render'da false, bağlanmadan sonra yazılıyor.
   */
  const [isIosApp, setIsIosApp] = useState(false);
  // WhatsApp/Instagram/Facebook iç tarayıcısında Google ve Apple girişi
  // çalışmıyor; uyarı yalnız orada gösterilir (aynı hydration kuralı).
  const [inAppBrowser, setInAppBrowser] = useState(false);
  useEffect(() => {
    setIsAndroidNativeApp(isAndroidNativeShell());
    setIsIosApp(isIosNativeApp());
    // Uygulamaların kendi görünümünde asla gösterilmez: iOS'ta Safari'ye
    // yönlendiren her metin Apple incelemesinde ret sebebi.
    setInAppBrowser(isInAppBrowser() && !isAndroidNativeShell() && !isIosNativeApp());
  }, []);
  const [pendingVerification, setPendingVerification] = useState<{
    email: string;
    startAtCode: boolean;
  } | null>(null);
  // Kayıt yöntemi ne olursa olsun (şifre, e-posta kodu, Google, Apple) ad
  // soyad zorunlu: Google/Apple hesabı paylaşmayabiliyor, bu durumda e-posta
  // doğrulandıktan sonra burada tamamlanması istenir.
  const [needsFullName, setNeedsFullName] = useState(false);
  const [fullNameInput, setFullNameInput] = useState("");
  // Kayıt kapısının son adımı: anasayfaya geçmeden önce bildirim/konum izni
  // bir kez istenir (bkz. OnboardingPermissions). "Devam et" ile kapanınca
  // localStorage'a yazılır, bir daha hiç çıkmaz.
  const [needsPermissions, setNeedsPermissions] = useState(false);
  const [permissionsAcknowledged, setPermissionsAcknowledged] = useState(false);
  const isCustomerAccount = !access.isVendor && !access.isFounder && !access.isPageManager;
  const profileQuery = useQuery({
    queryKey: ["my-profile-gate", user?.id ?? "anon"],
    enabled: Boolean(user) && isCustomerAccount,
    queryFn: () => fetchProfile(),
  });
  // Sunucu URL'deki OAuth dönüş parametrelerini göremez, bu yüzden ilk
  // render'da mutlaka false olmalı. Değeri useState başlatıcısında okumak,
  // sunucunun bastığı giriş formuyla istemcinin bastığı "tamamlanıyor"
  // ekranını ayırıyordu; React bunu hydration uyuşmazlığı sayıp (#418) tüm
  // /auth ağacını atıp yeniden kuruyor ve bu sırada sayfa tepkisiz kalıyordu.
  // Gerçek değer aşağıdaki efektte, bağlanma sonrası yazılıyor.
  const [googleCompleting, setGoogleCompleting] = useState(false);
  const [androidHandoffPending, setAndroidHandoffPending] = useState(false);
  // Bu sekme akışı başlatmadıysa giriş burada değil, uygulamada tamamlanır.
  const [completesInApp, setCompletesInApp] = useState(false);
  const [appleCompleting, setAppleCompleting] = useState(false);
  const [appleAndroidHandoffPending, setAppleAndroidHandoffPending] = useState(false);
  useEffect(() => {
    if (isGoogleOAuthCallbackParams()) setGoogleCompleting(true);
    if (isAppleOAuthCallbackParams()) setAppleCompleting(true);
  }, []);
  // Native akış başlayıp başarısız olursa giriş sessizce ölmesin: tarayıcıya düş.
  const { busy: googleNativeBusy, start: startNativeGoogle } = useNativeGoogleSignIn(() => {
    void startBrowserGoogle();
  });

  useEffect(() => {
    if (!oauthError) return;
    if (isGoogleOAuthCallbackParams()) return;
    if (isAppleOAuthCallbackParams()) return;
    toast.error(humanizeOAuthError(oauthErrorDescription || oauthError));
  }, [oauthError, oauthErrorDescription]);

  useEffect(() => {
    if (!isGoogleOAuthCallbackParams()) return;
    // Google'ın dönüş sayfası Android'de ayrı bir tarayıcı sekmesinde açılabilir;
    // otomatik intent:// yönlendirmesi kullanıcı dokunuşu olmadan her Chrome/OEM'de
    // tetiklenmeyebilir, bu yüzden bu durumu yakalayıp elle "Uygulamaya dön" göster.
    const isAndroidHandoff = isOrphanedAndroidOAuthBrowser();
    if (isAndroidHandoff) setAndroidHandoffPending(true);
    if (!readGoogleOAuthPkce()?.nonce) setCompletesInApp(true);
    let cancelled = false;
    setGoogleCompleting(true);
    // Beklenmedik bir durumda ekran sonsuza kadar bekleme metninde kalmasın.
    const release = window.setTimeout(() => {
      if (!cancelled) setGoogleCompleting(false);
    }, 12_000);
    void completeGoogleOAuthFromCallback()
      .then((result) => {
        if (cancelled) return;
        stripOAuthCallbackFromUrl();
        if (result?.ok === false) {
          toast.error(result.error);
          setAndroidHandoffPending(false);
        }
        if (result?.ok === true && (isAndroidHandoff || !readGoogleOAuthPkce()?.nonce)) return;
        setGoogleCompleting(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        stripOAuthCallbackFromUrl();
        toast.error(
          humanizeOAuthError(
            error instanceof Error ? error.message : "Google girişi tamamlanamadı.",
          ),
        );
        setAndroidHandoffPending(false);
        setGoogleCompleting(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(release);
    };
  }, []);

  useEffect(() => {
    if (!isAppleOAuthCallbackParams()) return;
    // Apple'ın dönüş sayfası Android'de ayrı bir tarayıcı sekmesinde açılabilir;
    // otomatik intent:// yönlendirmesi kullanıcı dokunuşu olmadan her Chrome/OEM'de
    // tetiklenmeyebilir, bu yüzden bu durumu yakalayıp elle "Uygulamaya dön" göster.
    const isAndroidHandoff = isOrphanedAndroidAppleOAuthBrowser();
    if (isAndroidHandoff) setAppleAndroidHandoffPending(true);
    let cancelled = false;
    setAppleCompleting(true);
    const release = window.setTimeout(() => {
      if (!cancelled) setAppleCompleting(false);
    }, 12_000);
    void completeAppleOAuthFromCallback()
      .then((result) => {
        if (cancelled) return;
        stripOAuthCallbackFromUrl();
        if (result?.ok === false) {
          toast.error(result.error);
          setAppleAndroidHandoffPending(false);
        }
        if (result?.ok === true && isAndroidHandoff) return;
        setAppleCompleting(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        stripOAuthCallbackFromUrl();
        toast.error(
          humanizeAppleOAuthError(
            error instanceof Error ? error.message : "Apple girişi tamamlanamadı.",
          ),
        );
        setAppleAndroidHandoffPending(false);
        setAppleCompleting(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(release);
    };
  }, []);

  useEffect(() => {
    if (!user || access.loading) return;
    if (!user.email_confirmed_at) {
      if (user.email) setPendingVerification({ email: user.email, startAtCode: false });
      return;
    }
    // Vendor/kurucu hesapları iletişim bilgisini ayrı akışlardan alır
    // (işletme başvurusu, sayfa yöneticisi paneli); bu adım yalnızca müşteri
    // hesapları için.
    if (isCustomerAccount) {
      if (profileQuery.isLoading) return;
      if (!hasCompleteFullName(profileQuery.data?.full_name)) {
        setNeedsFullName(true);
        return;
      }
    }
    setNeedsFullName(false);

    // Yalnızca müşteri hesaplarında, hesap başına bir kez: anasayfaya
    // geçmeden önce bildirim/konum izni açıkça istenir.
    if (isCustomerAccount && !permissionsAcknowledged && !hasSeenOnboardingPermissions(user.id)) {
      setNeedsPermissions(true);
      return;
    }
    setNeedsPermissions(false);

    // Kullanıcı hangi sayfadan girişe başladıysa oraya geri döner (beyaz liste).
    let target: string | null = null;
    try {
      target = resolvePostLoginTarget([
        readPostLoginIntent(),
        sessionStorage.getItem(GOOGLE_OAUTH_RETURN_PATH_KEY),
        sessionStorage.getItem(APPLE_OAUTH_RETURN_PATH_KEY),
        redirect,
      ]);
      if (target) {
        clearPostLoginIntent();
        sessionStorage.removeItem(GOOGLE_OAUTH_RETURN_PATH_KEY);
        sessionStorage.removeItem(APPLE_OAUTH_RETURN_PATH_KEY);
      }
    } catch {
      /* private mode */
      target = resolvePostLoginTarget([redirect]);
    }
    if (target) {
      navigate({ to: target, replace: true });
      return;
    }

    // Rolün varsayılan hedefi: sahip ve bölge yöneticisi /kurucu, işletme /vendor/dashboard.
    if (access.homePath !== "/") {
      navigate({ to: access.homePath, replace: true });
      return;
    }
    navigate({ to: "/", replace: true });
  }, [
    user,
    access.loading,
    access.homePath,
    isCustomerAccount,
    profileQuery.isLoading,
    profileQuery.data,
    permissionsAcknowledged,
    redirect,
    navigate,
  ]);

  const vendorPortal = portal === "vendor";

  async function submitFullName(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = fullNameInput.trim();
    if (trimmed.length < 2) {
      toast.error("Ad soyad girin.");
      return;
    }
    // Sunucu (checkFullName) tek kelimeyi reddediyor; burada erken
    // yakalamak bir ağ turu beklemeden net bir mesaj gösterir. YAŞANDI:
    // yalnızca "İsmail" yazılıp gönderildi, sunucu reddetti ama ekranda
    // tam olarak neden reddedildiği belirsizdi.
    if (!trimmed.includes(" ")) {
      toast.error('Ad ve soyadınızı birlikte yazın (ör. "Ahmet Yılmaz").');
      return;
    }
    setBusy(true);
    try {
      await saveFullName({ data: { full_name: trimmed } });
      await queryClient.invalidateQueries({ queryKey: ["my-profile-gate", user?.id ?? "anon"] });
    } catch (error) {
      toast.error(toPublicErrorMessage(error, "Ad soyad kaydedilemedi."));
    } finally {
      setBusy(false);
    }
  }

  function finishPermissions() {
    if (user) markOnboardingPermissionsSeen(user.id);
    setPermissionsAcknowledged(true);
    setNeedsPermissions(false);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        if (phone.trim() && phone.replace(/\D/g, "").length < 10) {
          throw new Error("Telefon numarası en az 10 haneli olmalı.");
        }
        const input = {
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim(),
        };
        // Sunucuyla aynı kurallar burada da: sunucunun doğrulama hatası
        // istemciye okunaklı ulaşmıyor, kullanıcı yalnız "Kayıt
        // tamamlanamadı" görüyordu (ör. ad soyad tek kelimeyken).
        const checked = registerSchema.safeParse(input);
        if (!checked.success) {
          throw new Error(checked.error.issues[0]?.message ?? "Bilgileri kontrol edin.");
        }
        // Tek doğrulama akışı: hesap doğrulanmamış oluşturulur, 6 haneli kod gönderilir.
        const result = await register({ data: input });
        if (!result.ok) throw new Error(result.error);
        setPendingVerification({ email: email.trim(), startAtCode: true });
        // Var olan hesapta yazılan şifre kaydedilmez; bunu söylememek
        // kullanıcıyı "şifremi belirledim" sanıp giriş deneyen bir döngüye
        // sokuyordu.
        toast.success(
          result.existing
            ? "Bu e-posta zaten kayıtlı. Giriş için e-postanıza 6 haneli kod gönderdik. Yazdığınız şifre kaydedilmedi."
            : "Kayıt alındı. E-postanıza gönderilen 6 haneli kodu girin.",
        );
      } else {
        // Kayıt ve kodla giriş e-postayı kırpıp küçük harfe çeviriyor;
        // şifreyle giriş de aynı adresi aramalı.
        const { data: signed, error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
        if (signed.user && !signed.user.email_confirmed_at) {
          await supabase.auth.signOut();
          setPendingVerification({ email: email.trim(), startAtCode: false });
          toast.error("E-posta adresiniz doğrulanmadı. Lütfen 6 haneli kodu isteyin.");
          return;
        }
        toast.success("Hoş geldiniz!");
      }
    } catch (error) {
      toast.error(
        mode === "signup"
          ? signupErrorMessage(error)
          : humanizeAuthError(error, "Giriş yapılamadı."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function startBrowserGoogle() {
    if (isInAppBrowser()) {
      toast.error(
        "Google girişi WhatsApp / Instagram / Facebook içi tarayıcıda çalışmaz. Bağlantıyı Chrome veya Safari ile açın.",
      );
      return;
    }
    try {
      const result = await startGoogleOAuth();
      if (!result.ok) toast.error(result.error);
    } catch (error) {
      toast.error(
        humanizeOAuthError(error instanceof Error ? error.message : "Google girişi başlatılamadı."),
      );
    }
  }

  async function handleGoogle() {
    // Credential Manager köprüsü varsa hesap seçimi uygulama içinde yapılır.
    if (startNativeGoogle()) return;
    // iOS: GoogleSignIn SDK'sı hesap seçimini uygulama içinde tamamlar.
    if (hasNativeIosAuth("signInWithGoogle")) {
      setBusy(true);
      try {
        const result = await signInWithNativeIosGoogle();
        if (result.ok === null) return;
        if (!result.ok) toast.error(result.error);
        return;
      } catch (error) {
        // Buraya düşen her şey aksi hâlde sessizce yutulurdu.
        reportSignInFailure(
          "ios-native-google",
          error,
          "Google girişi tamamlanamadı. Tekrar deneyin ya da e-posta ile giriş yapın.",
        );
        return;
      } finally {
        setBusy(false);
      }
    }
    // Buraya düşmek, köprünün bulunamadığı anlamına gelir. iOS'ta tarayıcı
    // akışına geçmek Apple'ın reddettiği davranışı birebir geri getirir
    // (Guideline 4: "kullanıcı giriş için varsayılan tarayıcıya çıkarılıyor").
    // Uygulama içinde görünür bir hata vermek, uygulamadan çıkmaktan iyidir;
    // e-posta ile giriş her koşulda açık duruyor.
    if (isIosNativeApp()) {
      toast.error(
        "Giriş şu anda başlatılamadı. Uygulamayı kapatıp yeniden açın ya da e-posta ile giriş yapın.",
      );
      return;
    }
    await startBrowserGoogle();
  }

  async function handleApple() {
    // iOS: ASAuthorizationController ile gerçek native ekran; tarayıcı yok.
    if (hasNativeIosAuth("signInWithApple")) {
      setBusy(true);
      try {
        const result = await signInWithNativeIosApple();
        if (result.ok === null) return;
        if (!result.ok) toast.error(result.error);
        return;
      } catch (error) {
        reportSignInFailure(
          "ios-native-apple",
          error,
          "Apple girişi tamamlanamadı. Tekrar deneyin ya da e-posta ile giriş yapın.",
        );
        return;
      } finally {
        setBusy(false);
      }
    }
    // Buraya düşmek, köprünün bulunamadığı anlamına gelir. iOS'ta tarayıcı
    // akışına geçmek Apple'ın reddettiği davranışı birebir geri getirir
    // (Guideline 4: "kullanıcı giriş için varsayılan tarayıcıya çıkarılıyor").
    // Uygulama içinde görünür bir hata vermek, uygulamadan çıkmaktan iyidir;
    // e-posta ile giriş her koşulda açık duruyor.
    if (isIosNativeApp()) {
      toast.error(
        "Giriş şu anda başlatılamadı. Uygulamayı kapatıp yeniden açın ya da e-posta ile giriş yapın.",
      );
      return;
    }
    if (isInAppBrowser()) {
      toast.error(
        "Apple girişi WhatsApp / Instagram / Facebook içi tarayıcıda çalışmaz. Bağlantıyı Chrome veya Safari ile açın.",
      );
      return;
    }
    try {
      const result = await startAppleOAuth();
      if (!result.ok) toast.error(humanizeAppleOAuthError(result.error));
    } catch (error) {
      toast.error(
        humanizeAppleOAuthError(
          error instanceof Error ? error.message : "Apple girişi başlatılamadı.",
        ),
      );
    }
  }

  if (googleCompleting) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16">
        <h1 className="text-3xl">Google ile giriş</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {completesInApp
            ? "Giriş onaylandı. Uygulamaya dönün — giriş orada otomatik tamamlanıyor."
            : "Yetkilendirme tamamlanıyor, lütfen bekleyin…"}
        </p>
        {androidHandoffPending ? (
          <div className="mt-6 rounded-3xl border border-border bg-card p-5 text-sm">
            <p className="text-muted-foreground">
              Uygulama otomatik açılmadıysa aşağıdaki butona dokunun.
            </p>
            <Button className="mt-3 w-full rounded-full" onClick={() => returnToAndroidApp()}>
              Uygulamaya dön
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  if (appleCompleting) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16">
        <h1 className="text-3xl">Apple ile giriş</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Yetkilendirme tamamlanıyor, lütfen bekleyin…
        </p>
        {appleAndroidHandoffPending ? (
          <div className="mt-6 rounded-3xl border border-border bg-card p-5 text-sm">
            <p className="text-muted-foreground">
              Uygulama otomatik açılmadıysa aşağıdaki butona dokunun.
            </p>
            <Button className="mt-3 w-full rounded-full" onClick={() => returnToAndroidAppApple()}>
              Uygulamaya dön
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  if (needsPermissions) {
    return (
      <div className="mx-auto w-full max-w-md px-4 py-16">
        <OnboardingPermissions isBusiness={access.isVendor} onContinue={finishPermissions} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-16">
      {mode === "signup" && !vendorPortal ? (
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/logo-mark-transparent.png"
            alt=""
            className="size-14 object-contain"
            width={56}
            height={56}
          />
          <p className="mt-2 text-sm text-muted-foreground">
            Silvan'ın yerel pazarı. Devam etmek için hesabınızı oluşturun.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Yerel işletmeler
            </span>
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Hızlı teslimat
            </span>
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Güvenli hesap
            </span>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1 text-sm">
        {(
          [
            ["customer", "Müşteri girişi"],
            ["vendor", "İşletme girişi"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            data-testid={`auth-portal-${value}`}
            onClick={() => {
              setPortal(value);
              if (value === "vendor") setMode("signin");
            }}
            className={`rounded-full px-3 py-2 transition ${
              portal === value
                ? "bg-card font-medium shadow-card"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <h1 className="mt-6 text-3xl" data-testid="auth-heading">
        {vendorPortal ? "İşletme girişi" : mode === "signin" ? "Giriş yap" : "Hesap oluştur"}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {vendorPortal
          ? "İşletme telefonunuzu veya e-postanızı girin; e-postanıza 6 haneli giriş kodu gönderilir."
          : "Sipariş vermek ve adreslerinizi kaydetmek için hesabınızı kullanın."}
      </p>

      {mode === "signin" && !vendorPortal ? (
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-muted p-1 text-sm">
          {(
            [
              ["password", "Şifre ile"],
              ["code", "E-posta kodu ile"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-testid={`auth-method-${value}`}
              onClick={() => setMethod(value)}
              className={`rounded-full px-3 py-2 transition ${
                method === value
                  ? "bg-card font-medium shadow-card"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {vendorPortal ? (
        <div className="mt-8 space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6">
          <VendorPhoneLogin />
          <div className="border-t border-border/70 pt-4 text-center">
            <p className="text-sm text-muted-foreground">İşletmeniz yok mu?</p>
            <Link
              to="/isletme-basvuru"
              className="mt-2 inline-flex w-full items-center justify-center rounded-full border border-border px-4 py-2 text-sm font-medium transition hover:bg-secondary"
            >
              Başvuru yapın
            </Link>
          </div>
        </div>
      ) : pendingVerification ? (
        <div className="mt-6 space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6">
          <p className="text-sm text-muted-foreground">
            Hesabınız oluşturuldu ancak <strong>e-posta doğrulanmadı</strong>.{" "}
            {pendingVerification.email} adresine gönderilen 6 haneli kodu girerek hesabınızı aktif
            edin.
          </p>
          <EmailCodeLogin
            idPrefix="signup-otp"
            allowSignUp={false}
            initialEmail={pendingVerification.email}
            startAtCode={pendingVerification.startAtCode}
            onVerified={() => {
              setPendingVerification(null);
              toast.success("E-postanız doğrulandı, hoş geldiniz!");
            }}
          />
        </div>
      ) : needsFullName ? (
        <div className="mt-6 space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6">
          <p className="text-sm text-muted-foreground">
            Hesabınızı tamamlamak için <strong>ad soyadınızı</strong> girin. Bu, Google/Apple ile
            girişte paylaşılmamış olabilir; sipariş ve teslimat için gereklidir.
          </p>
          <form onSubmit={(event) => void submitFullName(event)} className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="complete-full-name">Ad soyad</Label>
              <Input
                id="complete-full-name"
                autoComplete="name"
                placeholder="Ad Soyad (ör. Ahmet Yılmaz)"
                value={fullNameInput}
                onChange={(event) => setFullNameInput(event.target.value)}
                required
                autoFocus
                className="rounded-xl"
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full rounded-full" size="lg">
              {busy ? "Kaydediliyor…" : "Devam et"}
            </Button>
          </form>
        </div>
      ) : mode === "signin" && method === "code" ? (
        <div className="mt-6 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6">
          <EmailCodeLogin
            idPrefix="user-otp"
            allowSignUp={false}
            initialEmail={email}
            onVerified={() => {
              toast.success("Giriş başarılı!");
            }}
          />
        </div>
      ) : (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="mt-8 space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6"
        >
          {mode === "signup" ? (
            <div className="space-y-2">
              <Label htmlFor="fullName">Ad soyad</Label>
              <Input
                id="fullName"
                name="name"
                autoComplete="name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
                className="rounded-xl"
              />
            </div>
          ) : null}
          {mode === "signup" ? (
            <div className="space-y-2">
              <Label htmlFor="phone">Telefon numarası (opsiyonel)</Label>
              <Input
                id="phone"
                name="tel"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="05xx xxx xx xx"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="rounded-xl"
              />
              <p className="text-xs text-muted-foreground">
                Sipariş verirken kurye iletişimi için adres adımında istenir.
              </p>
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="email">E-posta</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Şifre</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={6}
              required
              className="rounded-xl"
            />
          </div>
          <Button type="submit" disabled={busy} className="w-full rounded-full" size="lg">
            {mode === "signin" ? "Giriş yap" : "Kayıt ol"}
          </Button>
        </form>
      )}

      {vendorPortal ? null : (
        <>
          {inAppBrowser ? (
            <p className="mt-4 rounded-2xl bg-muted px-3 py-2 text-center text-xs text-muted-foreground">
              Google ve Apple girişi WhatsApp, Instagram veya Facebook içinde çalışmaz. Bağlantıyı
              Chrome veya Safari ile açın ya da e-posta ile devam edin.
            </p>
          ) : null}
          <div className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            veya
            <span className="h-px flex-1 bg-border" />
          </div>

          <Button
            type="button"
            variant="outline"
            size="lg"
            className="mt-4 w-full rounded-full"
            disabled={googleNativeBusy}
            onClick={() => void handleGoogle()}
          >
            {googleNativeBusy ? "Google hesabı seçiliyor…" : "Google ile devam et"}
          </Button>

          {isAndroidNativeApp ? null : (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="mt-3 w-full rounded-full"
                onClick={() => void handleApple()}
              >
                Apple ile devam et
              </Button>
            </>
          )}
        </>
      )}

      {vendorPortal ? null : (
        <button
          type="button"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          data-testid="auth-toggle-mode"
          className="mt-5 w-full text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          {mode === "signin"
            ? "Hesabınız yok mu? Kayıt olun"
            : "Zaten hesabınız var mı? Giriş yapın"}
        </button>
      )}
    </div>
  );
}
