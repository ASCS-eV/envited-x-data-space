import { parseEnv } from './index'

const KEY = JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'd' })
const PROD = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://u:p@db/envited_x',
  FRONTEND_URL: 'https://envited-x.net',
  OIDC_ISSUER_URL: 'https://id.example',
  OIDC_CLIENT_ID: 'envited-x',
  OIDC_CLIENT_SECRET: 's3cret',
  OIDC_REDIRECT_URI: 'https://envited-x.net/api/auth/callback',
  JWT_SIGNING_KEY: KEY,
  S3_ENDPOINT: 'http://garage:3900',
  S3_ACCESS_KEY: 'a',
  S3_SECRET_KEY: 'b',
}

describe('parseEnv', () => {
  it('falls back to the dev stack outside production', () => {
    const config = parseEnv({ NODE_ENV: 'test' })
    expect(config.databaseUrl).toContain('localhost')
    expect(config.oidc.signingKey).toBeUndefined()
    expect(config.maxUploadBytes).toBe(2 * 1024 ** 3)
  })

  it('accepts a complete production env', () => {
    expect(parseEnv(PROD).oidc.signingKey).toMatchObject({ kty: 'EC', crv: 'P-256' })
  })

  it.each([
    ['blank signing key', { JWT_SIGNING_KEY: '' }, 'JWT_SIGNING_KEY'],
    ['non-JSON signing key', { JWT_SIGNING_KEY: 'nope' }, 'JWT_SIGNING_KEY'],
    [
      'public-only signing key',
      { JWT_SIGNING_KEY: JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y' }) },
      'JWT_SIGNING_KEY',
    ],
    ['missing client secret', { OIDC_CLIENT_SECRET: undefined }, 'OIDC_CLIENT_SECRET'],
    ['http issuer', { OIDC_ISSUER_URL: 'http://id.example' }, 'OIDC_ISSUER_URL'],
    ['fresh window above cap', { FRESH_AUTH_MAX_SECONDS: '99999' }, 'FRESH_AUTH_MAX_SECONDS'],
    ['session above 6h', { SESSION_MAX_SECONDS: '86400' }, 'SESSION_MAX_SECONDS'],
    ['unparseable upload cap', { MAX_UPLOAD_BYTES: '2GB' }, 'MAX_UPLOAD_BYTES'],
  ])('refuses %s in production', (_, override, field) => {
    expect(() => parseEnv({ ...PROD, ...override })).toThrow(field)
  })
})
