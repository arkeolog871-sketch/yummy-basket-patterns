/** New-account options exposed by the registration screens. */
export const REGISTRATION_PROVIDERS = ["google", "apple"] as const;
export function showExistingAccountForm(mode: "signin" | "signup"): boolean {
  return mode === "signin";
}
export const APPLICATION_EMAIL_SIGNUP_ALLOWED = false;
/**
 * Accounts created with e-mail before social-only registration still need a way in
 * (also the store review demo account). Shown as a discreet link, never as a main option.
 */
export const LEGACY_EMAIL_SIGNIN_VISIBLE = false;
