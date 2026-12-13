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
export const LEGACY_EMAIL_SIGNIN_VISIBLE = true;
/**
 * Business sign-in by e-mailed code is off: a code request comes from a signed-out
 * caller, so anyone who knew a business phone or e-mail could make the app send that
 * business sign-in e-mails. Businesses sign in with Google, Apple or their password.
 * Checked on the server; turn it back on only with the owner's decision.
 */
export const VENDOR_EMAIL_CODE_LOGIN_ENABLED = false;
