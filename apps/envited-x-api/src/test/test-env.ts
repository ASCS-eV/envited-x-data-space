/**
 * Integration-test env, applied by jest globalSetup + setupFiles (before the app is imported).
 * apps/envited-x-api/.env (optional) supplies S3 / Fuseki settings; DB, OIDC and session
 * settings are forced to test values. CI has no .env: S3_* / FUSEKI_* come from the job env.
 */
import { generateKeyPairSync } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const TEST_CLIENT = { clientId: 'envited-x-test', clientSecret: 'envited-x-test-secret' } as const
export const FRONTEND_URL = 'http://localhost:4202'
export const SESSION_COOKIE = 'envited_x_session'

/** TEST_DATABASE_URL, else DATABASE_URL with the database swapped for envited_x_test. */
const testDatabaseUrl = () => {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL
  const url = new URL(process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/envited_x')
  url.pathname = '/envited_x_test'
  return url.toString()
}

const sessionKey = () => {
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })
  process.env.JWT_SIGNING_KEY_TEST = JSON.stringify(jwk)
  return process.env.JWT_SIGNING_KEY_TEST
}

export const applyTestEnv = () => {
  const envFile = path.join(APP_ROOT, '.env')
  // never overrides variables already set (CI job env wins)
  if (existsSync(envFile)) process.loadEnvFile(envFile)

  const databaseUrl = testDatabaseUrl()
  const dbName = new URL(databaseUrl).pathname.slice(1)
  // TRUNCATEs between tests — never point this at a real database
  if (!dbName.endsWith('_test')) throw new Error(`refusing to use non-test database '${dbName}'`)

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    FRONTEND_URL,
    OIDC_CLIENT_ID: TEST_CLIENT.clientId,
    OIDC_CLIENT_SECRET: TEST_CLIENT.clientSecret,
    OIDC_REDIRECT_URI: `${FRONTEND_URL}/api/auth/callback`,
    SESSION_COOKIE_NAME: SESSION_COOKIE,
    SESSION_MAX_SECONDS: '21600',
    FRESH_AUTH_MAX_SECONDS: '300',
    FRESH_PASSKEY_MAX_SECONDS: '360',
    // fresh ES256 session key per run (exercises the configured-key path)
    JWT_SIGNING_KEY: process.env.JWT_SIGNING_KEY_TEST ?? sessionKey(),
  })
  return { databaseUrl, dbName }
}
