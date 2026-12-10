/**
 * Başvuru incelemesinde çıkar çatışması kuralı (istemci ve sunucu için güvenli).
 *
 * Bölge yöneticisi kendi hesabıyla yaptığı başvuruyu onaylayamaz/reddedemez:
 * onay, başvuranı işletmenin yetkilisi yapar; bağımsız inceleme olmadan kişi
 * kendine işletme hesabı açmış olurdu. Ana hesap sahibi (kurucu) zaten bütün
 * yetkilere sahip olduğu için kapsam dışıdır.
 */
export const OWN_APPLICATION_REVIEW_MESSAGE =
  "Kendi başvurunuzu sonuçlandıramazsınız; başvuruyu başka bir yetkili incelemeli.";

export function canReviewApplication(input: {
  reviewerIsOwner: boolean;
  reviewerId: string;
  applicantUserId: string | null | undefined;
}): boolean {
  if (input.reviewerIsOwner) return true;
  return !input.applicantUserId || input.applicantUserId !== input.reviewerId;
}

export function assertCanReviewApplication(input: {
  reviewerIsOwner: boolean;
  reviewerId: string;
  applicantUserId: string | null | undefined;
}): void {
  if (!canReviewApplication(input)) throw new Error(OWN_APPLICATION_REVIEW_MESSAGE);
}
