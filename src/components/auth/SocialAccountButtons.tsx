import { Button } from "@/components/ui/button";

type Props = {
  onGoogle: () => void;
  onApple: () => void;
  googleBusy?: boolean;
  disabled?: boolean;
  hideApple?: boolean;
  action?: SocialAction;
};

export type SocialAction = "continue" | "signin" | "signup";
const ACTION_SUFFIX: Record<SocialAction, string> = {
  continue: "ile devam et",
  signin: "ile giriş yap",
  signup: "ile kaydol",
};

export function SocialAccountButtons({ onGoogle, onApple, googleBusy = false, disabled = false, hideApple = false, action = "continue" }: Props) {
  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" className="social-google h-12 w-full rounded-full px-3 text-sm font-medium [&_svg]:size-[18px]" disabled={disabled || googleBusy} onClick={onGoogle}>
        <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
        {googleBusy ? "Google hesabı seçiliyor…" : `Google ${ACTION_SUFFIX[action]}`}
      </Button>
      {hideApple ? null : <AppleAccountButton onClick={onApple} disabled={disabled || googleBusy} action={action} />}
    </div>
  );
}

export function AppleAccountButton({ onClick, disabled = false, action = "continue" }: { onClick: () => void; disabled?: boolean; action?: SocialAction }) {
  return <Button type="button" variant="outline" className="social-apple h-12 w-full rounded-full px-3 text-[20px] font-medium" disabled={disabled} onClick={onClick}>Apple {ACTION_SUFFIX[action]}</Button>;
}
