import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useNativeGoogleSignIn } from "@/hooks/useNativeGoogleSignIn";
import { startGoogleOAuth, humanizeOAuthError } from "@/lib/google-oauth";
import { startAppleOAuth } from "@/lib/apple-oauth";
import { isAndroidNativeShell } from "@/lib/native-shell";
import { hasNativeIosAuth, isIosNativeApp, signInWithNativeIosGoogle, signInWithNativeIosApple } from "@/lib/ios-native-auth";
import { rememberPostLoginIntent } from "@/lib/post-login-intent";

export function useWelcomeSocialRegistration(pathname: string) {
  const [hideApple, setHideApple] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setHideApple(isAndroidNativeShell()); }, []);
  async function browserGoogle() {
    try {
      const result = await startGoogleOAuth();
      if (!result.ok) toast.error(result.error);
    } catch (error) { toast.error(humanizeOAuthError(error instanceof Error ? error.message : "")); }
  }
  const { busy: googleBusy, start: startNativeGoogle } = useNativeGoogleSignIn(() => { void browserGoogle(); });
  async function start(provider: "google" | "apple") {
    rememberPostLoginIntent(pathname);
    if (provider === "google" && startNativeGoogle()) return;
    setBusy(true);
    try {
      const method = provider === "google" ? "signInWithGoogle" : "signInWithApple";
      if (hasNativeIosAuth(method)) {
        const result = await (provider === "google" ? signInWithNativeIosGoogle() : signInWithNativeIosApple());
        if (result.ok === false) toast.error(result.error);
        return;
      }
      if (isIosNativeApp()) {
        toast.error("Giriş şu anda başlatılamadı. Uygulamayı kapatıp yeniden açın.");
        return;
      }
      if (provider === "google") await browserGoogle();
      else {
        const result = await startAppleOAuth();
        if (!result.ok) toast.error(result.error);
      }
    } catch { toast.error("Hesap seçimi başlatılamadı. Lütfen tekrar deneyin."); }
    finally { setBusy(false); }
  }
  return { start, hideApple, busy, googleBusy };
}
