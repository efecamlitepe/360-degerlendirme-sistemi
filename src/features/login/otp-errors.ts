import { AUTH_MESSAGES } from "@/lib/auth/roles";

export const OTP_MESSAGES = {
  noAccount:
    "Bu e-postayla kayıtlı hesap yok. E-posta adresini kontrol et.",
  sendRateLimited:
    "Yeni kod için kısa bir süre beklemek gerekiyor. Bir dakika sonra tekrar dene.",
  sendFailed: "Kod gönderilemedi. Lütfen biraz sonra tekrar dene.",
  invalidOrExpired:
    "Kod hatalı ya da süresi dolmuş (kod 1 saat geçerlidir). Kodu kontrol et veya yeni kod iste.",
  verifyRateLimited:
    "Deneme sınırına ulaşıldı. Birkaç dakika sonra tekrar dene.",
  // Validity mirrors the shared Supabase "Email OTP Expiration" (3600 s).
  codeSent: "Kod e-posta adresine gönderildi, 1 saat geçerlidir.",
} as const;

type AuthErrorLike = { code?: string | null; status?: number | null } | null;

/**
 * signInWithOtp is called with shouldCreateUser: false, so an unknown email
 * comes back as otp_disabled / signup_disabled ("Signups not allowed for otp")
 * rather than creating an account. PO decision: say that no account exists.
 */
export function sendCodeErrorMessage(error: AuthErrorLike): string {
  switch (error?.code) {
    case "otp_disabled":
    case "signup_disabled":
    case "user_not_found":
      return OTP_MESSAGES.noAccount;
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return OTP_MESSAGES.sendRateLimited;
    default:
      return error?.status === 429
        ? OTP_MESSAGES.sendRateLimited
        : OTP_MESSAGES.sendFailed;
  }
}

/**
 * Supabase answers both a wrong and an expired code with otp_expired (403),
 * so the two cannot be told apart and share one message.
 */
export function verifyCodeErrorMessage(error: AuthErrorLike): string {
  switch (error?.code) {
    case "otp_expired":
      return OTP_MESSAGES.invalidOrExpired;
    case "over_request_rate_limit":
      return OTP_MESSAGES.verifyRateLimited;
    default:
      if (error?.status === 429) return OTP_MESSAGES.verifyRateLimited;
      if (error?.status === 403 || error?.status === 400) {
        return OTP_MESSAGES.invalidOrExpired;
      }
      return AUTH_MESSAGES.signInFailed;
  }
}
