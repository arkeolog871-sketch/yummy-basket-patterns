import { suggestEmailCorrection } from "@/lib/email-typo";

/** "gmai.com" gibi yazım hatalarında tek dokunuşla düzeltme önerisi. */
export function EmailTypoHint({
  email,
  onAccept,
}: {
  email: string;
  onAccept: (corrected: string) => void;
}) {
  const suggestion = suggestEmailCorrection(email);
  if (!suggestion) return null;
  return (
    <p className="text-xs text-muted-foreground" role="status" data-testid="email-typo-hint">
      Bunu mu demek istediniz?{" "}
      <button
        type="button"
        className="font-semibold text-primary underline underline-offset-4"
        onClick={() => onAccept(suggestion)}
      >
        {suggestion}
      </button>
    </p>
  );
}
