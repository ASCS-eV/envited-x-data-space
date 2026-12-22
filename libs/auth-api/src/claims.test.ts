import { parseIdTokenClaims } from './claims'

const base = {
  sub: 'urn:uuid:3f0c2a8e-0000-4000-8000-000000000001',
  email: 'alice@acme.example',
  email_verified: true,
  name: 'Alice Doe',
  org: { id: 'did:web:acme.example', name: 'ACME GmbH' },
  org_role: 'admin',
  service_role: 'admin',
  auth_time: 1_760_000_000,
  passkey_time: 1_759_999_900,
  iat: 1_760_000_100,
  iss: 'http://localhost:15444',
  aud: ['envited-x-dev'],
  credential: { vct: 'ignored' },
}

const without = (...keys: (keyof typeof base)[]) =>
  Object.fromEntries(Object.entries(base).filter(([key]) => !keys.includes(key as keyof typeof base)))

describe('parseIdTokenClaims', () => {
  it('parses the happy path and ignores unknown claims', () => {
    expect(parseIdTokenClaims(base)).toEqual({
      sub: base.sub,
      email: base.email,
      emailVerified: true,
      name: 'Alice Doe',
      org: { id: 'did:web:acme.example', name: 'ACME GmbH' },
      serviceRole: 'admin',
      authTime: 1_760_000_000,
      passkeyTime: 1_759_999_900,
    })
  })

  it('keeps a missing org as null (caller routes to onboarding)', () => {
    const claims = parseIdTokenClaims(without('org'))
    expect(claims).not.toBeNull()
    expect(claims?.org).toBeNull()
  })

  it('reads the ENVITED-X role from service_role, never from org_role', () => {
    expect(parseIdTokenClaims({ ...base, org_role: 'member', service_role: 'admin' })?.serviceRole).toBe('admin')
    expect(parseIdTokenClaims({ ...base, org_role: 'admin', service_role: 'member' })?.serviceRole).toBe('member')
  })

  it('maps service_role none and a missing service_role to null (caller refuses the login)', () => {
    expect(parseIdTokenClaims({ ...base, service_role: 'none' })?.serviceRole).toBeNull()
    expect(parseIdTokenClaims(without('service_role'))?.serviceRole).toBeNull()
    expect(parseIdTokenClaims({ ...without('service_role'), org_role: 'admin' })?.serviceRole).toBeNull()
  })

  it('carries passkey_time, null when absent', () => {
    expect(parseIdTokenClaims(base)?.passkeyTime).toBe(1_759_999_900)
    expect(parseIdTokenClaims(without('passkey_time'))?.passkeyTime).toBeNull()
  })

  it('falls back to iat when auth_time is absent', () => {
    expect(parseIdTokenClaims(without('auth_time'))?.authTime).toBe(1_760_000_100)
  })

  it('builds name from given/family name', () => {
    const rest = without('name')
    expect(parseIdTokenClaims({ ...rest, given_name: 'Alice', family_name: 'Doe' })?.name).toBe('Alice Doe')
    expect(parseIdTokenClaims(rest)?.name).toBeNull()
  })

  it('rejects invalid claims', () => {
    expect(parseIdTokenClaims(null)).toBeNull()
    expect(parseIdTokenClaims({ ...base, email: undefined })).toBeNull()
    expect(parseIdTokenClaims({ ...base, service_role: 'owner' })).toBeNull()
    expect(parseIdTokenClaims(without('auth_time', 'iat'))).toBeNull()
  })
})
