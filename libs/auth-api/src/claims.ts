import { z } from 'zod'

/** ENVITED-X roles an organisation can grant its people (service metadata at the identity provider). */
export const SERVICE_ROLE_VALUES = ['admin', 'member'] as const
export type SessionServiceRole = (typeof SERVICE_ROLE_VALUES)[number]

/**
 * id_token claims we rely on. zod strips unknown keys, so extra
 * claims (acr, amr, sid, credential, …) are ignored.
 */
const idTokenSchema = z.object({
  sub: z.string().min(1),
  email: z.string().min(1),
  email_verified: z.boolean().optional(),
  name: z.string().optional(),
  given_name: z.string().optional(),
  family_name: z.string().optional(),
  org: z.object({ id: z.string().min(1), name: z.string().min(1) }).optional(),
  // the organisation's chosen ENVITED-X role; `org_role` (role inside the org) is deliberately ignored
  service_role: z.enum([...SERVICE_ROLE_VALUES, 'none']).optional(),
  auth_time: z.number().int().positive().optional(),
  passkey_time: z.number().int().positive().optional(),
  iat: z.number().int().positive().optional(),
})

export interface IdTokenClaims {
  sub: string
  email: string
  emailVerified: boolean | null
  /** `name`, else `given_name family_name`, else null */
  name: string | null
  /** null ⇒ user has no organization → onboarding */
  org: { id: string; name: string } | null
  /** null ⇒ no ENVITED-X access (`service_role` none or absent) → refused at login */
  serviceRole: SessionServiceRole | null
  /** epoch seconds; `auth_time`, falling back to `iat` */
  authTime: number
  /**
   * epoch seconds of the wallet session's last passkey assertion (`passkey_time`,
   * a custom claim). null when the IdP did not send it → treated as not recent.
   */
  passkeyTime: number | null
}

/** Validates + normalizes raw id_token claims; null when unusable (→ login-failed). */
export const parseIdTokenClaims = (raw: unknown): IdTokenClaims | null => {
  const parsed = idTokenSchema.safeParse(raw)
  if (!parsed.success) return null
  const c = parsed.data
  const authTime = c.auth_time ?? c.iat
  if (authTime === undefined) return null
  const fullName = [c.given_name, c.family_name].filter(Boolean).join(' ')
  return {
    sub: c.sub,
    email: c.email,
    emailVerified: c.email_verified ?? null,
    name: c.name || fullName || null,
    org: c.org ?? null,
    serviceRole: c.service_role === undefined || c.service_role === 'none' ? null : c.service_role,
    authTime,
    passkeyTime: c.passkey_time ?? null,
  }
}
