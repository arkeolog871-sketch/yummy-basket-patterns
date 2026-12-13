import { z } from "zod";
import { checkFullName } from "@/lib/name-validation";
import { isTurkishMobile } from "@/lib/phone";
import { PROFILE_PHONE_MESSAGE, PROFILE_PHONE_REQUIRED } from "@/lib/profile-completion";

/** iOS otomatik büyük harfi e-posta eşleşmesini bozmasın. */
const authEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email("Geçerli bir e-posta adresi girin")
  .max(255);

export const otpSendSchema = z.object({
  email: authEmail,
  allowSignUp: z.boolean().optional(),
  purpose: z.enum(["login", "signup"]).optional(),
  /** Yönetim paneli girişi: kod yalnız panel hesabına gider. */
  panel: z.boolean().optional(),
});

export const otpVerifySchema = z.object({
  email: authEmail,
  code: z.union([z.string(), z.number()]),
  termsAccepted: z.boolean().optional().default(false),
});

export const sendOtpSchema = otpSendSchema;
export const verifyOtpSchema = otpVerifySchema;

export const registerSchema = z.object({
  email: authEmail,
  password: z.string().min(6, "Şifre en az 6 karakter olmalı").max(72),
  fullName: z
    .string()
    .trim()
    .min(2, "Ad soyad girin")
    .max(120)
    .superRefine((value, ctx) => {
      const result = checkFullName(value);
      if (!result.ok) ctx.addIssue({ code: "custom", message: result.reason });
    }),
  // Cep telefonu: PROFILE_PHONE_REQUIRED açıkken zorunlu, değilken isteğe
  // bağlı; girildiyse cep numarası olmalı (bkz. profile-completion.ts).
  phone: z
    .string()
    .trim()
    .max(20)
    .optional()
    .refine(
      (value) => (value ? isTurkishMobile(value) : !PROFILE_PHONE_REQUIRED),
      PROFILE_PHONE_MESSAGE,
    ),
});
