/**
 * Başvuru incelemesinde çıkar çatışması kuralı (istemci ve sunucu için güvenli).
 *
 * Hiçbir yetkili (ana hesap sahibi dahil) kendi başvurusunu
 * onaylayamaz/reddedemez: onay, başvuranı işletmenin yetkilisi yapar; bağımsız
 * inceleme olmadan kişi kendine işletme hesabı açmış olurdu. Başvuru kendi
 * hesabıyla yapılmışsa ya da başvurudaki iletişim e-postası inceleyenin
 * e-postasıysa (onay bu e-postanın hesabını işletme yetkilisi yapar) başvuru
 * inceleyene ait sayılır.
 */
export const OWN_APPLICATION_REVIEW_MESSAGE =
  "Kendi başvurunuzu sonuçlandıramazsınız; başvuruyu başka bir yetkili incelemeli.";

export type ApplicationReviewInput = {
  reviewerId: string;
  reviewerEmail?: string | null | undefined;
  applicantUserId: string | null | undefined;
  contactEmail?: string | null | undefined;
};

function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = a?.trim().toLowerCase();
  const right = b?.trim().toLowerCase();
  return Boolean(left && right && left === right);
}

export function canReviewApplication(input: ApplicationReviewInput): boolean {
  if (input.applicantUserId && input.applicantUserId === input.reviewerId) return false;
  return !sameEmail(input.reviewerEmail, input.contactEmail);
}

export function assertCanReviewApplication(input: ApplicationReviewInput): void {
  if (!canReviewApplication(input)) throw new Error(OWN_APPLICATION_REVIEW_MESSAGE);
}

/**
 * Belge incelemesi: işletmenin yetkilisi olan bir yönetici o işletmenin
 * belgesini onaylayamaz/reddedemez (kendi belgesini doğrulamış olurdu).
 */
export const OWN_DOCUMENT_REVIEW_MESSAGE =
  "Yetkilisi olduğunuz işletmenin belgesini sonuçlandıramazsınız; belgeyi başka bir yetkili incelemeli.";

export function assertCanReviewDocument(reviewerIsVendorOfBusiness: boolean): void {
  if (reviewerIsVendorOfBusiness) throw new Error(OWN_DOCUMENT_REVIEW_MESSAGE);
}
