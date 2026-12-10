export const config = {
  port: Number(process.env.PORT ?? 8788),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/envited_x',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:4202',
  oidc: {
    issuerUrl: process.env.OIDC_ISSUER_URL ?? 'http://localhost:15444',
    clientId: process.env.OIDC_CLIENT_ID ?? 'envited-x-dev',
    clientSecret: process.env.OIDC_CLIENT_SECRET ?? '',
    redirectUri: process.env.OIDC_REDIRECT_URI ?? 'http://localhost:4202/api/auth/callback',
    sessionCookieName: process.env.SESSION_COOKIE_NAME ?? 'envited_x_session',
    // hard session expiry: exp = auth_time + sessionMaxSeconds
    sessionMaxSeconds: Number(process.env.SESSION_MAX_SECONDS ?? 21600),
    // publish/unpublish need a credential presentation (auth_time) younger than this…
    freshAuthMaxSeconds: Number(process.env.FRESH_AUTH_MAX_SECONDS ?? 300),
    // …AND a passkey assertion (passkey_time) younger than this. Must exceed the wallet's
    // step-up age (300s on the reference stack) by the re-login round-trip time, otherwise a
    // re-login can come back with a tap the wallet still deems fresh but we already reject.
    freshPasskeyMaxSeconds: Number(process.env.FRESH_PASSKEY_MAX_SECONDS ?? 360),
  },
  s3: {
    endpoint: process.env.S3_ENDPOINT ?? 'http://localhost:3900',
    region: process.env.S3_REGION ?? 'garage',
    bucket: process.env.S3_BUCKET ?? 'assets',
    accessKey: process.env.S3_ACCESS_KEY ?? '',
    secretKey: process.env.S3_SECRET_KEY ?? '',
  },
  // unset FUSEKI_URL ⇒ graph sync disabled
  fuseki: {
    url: process.env.FUSEKI_URL || undefined,
    dataset: process.env.FUSEKI_DATASET || 'envited',
    user: process.env.FUSEKI_USER || 'admin',
    password: process.env.FUSEKI_PASSWORD || undefined,
  },
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 2 * 1024 * 1024 * 1024),
}

export type Config = typeof config
