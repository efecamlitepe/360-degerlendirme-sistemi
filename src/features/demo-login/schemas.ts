// TEMPORARY: demo sign-in for POs, to be removed before the showcase.
import { z } from "zod";

import { ROLES } from "@/lib/auth/roles";

export const DEMO_LOGIN_MESSAGES = {
  disabled: "Demo giriş şu an kapalı. Kendi e-posta adresinle giriş yap.",
  invalidRole: "Geçersiz rol seçildi. Listedeki rollerden birini seç.",
  notConfigured: "Bu rol için demo hesabı tanımlı değil. Durumu ekibe bildir.",
  signInFailed: "Demo hesabıyla giriş yapılamadı. Durumu ekibe bildir.",
  roleMismatch: "Demo hesabının rolü seçilen rolle uyuşmuyor. Durumu ekibe bildir.",
} as const;

export const demoLoginRoleSchema = z.enum(ROLES, {
  error: DEMO_LOGIN_MESSAGES.invalidRole,
});
