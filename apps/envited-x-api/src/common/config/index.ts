import { z } from 'zod'

/**
 * Env is parsed once at boot and the process refuses to start on a bad value. Development and test
 * fall back to the local dev stack; production must set every secret and endpoint explicitly.
 */
const url = z.url()
const seconds = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback)
const secret = z.string().min(1)

/** ES256 private JWK as one-line JSON. */
const signingKey = z
  .string()
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw) as unknown
    } catch {
      ctx.addIssue({ code: 'custom', message: 'must be JSON' })
      return z.NEVER
    }
  })
  .pipe(
    z.looseObject({
      kty: z.literal('EC'),
      crv: z.literal('P-256'),
      x: z.string().min(1),
      y: z.string().min(1),
      d: z.string().min(1),
    }),
  )

const emptyAsUndefined = (value: unknown) => (value === '' ? undefined : value)

const envSchema = (isProduction: boolean) => {
  /** Dev default; required (no default) in production. */
  const devDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
    isProduction ? schema : schema.default(fallback as never)
  const httpsInProduction = url.refine(value => !isProduction || value.startsWith('https://'), 'must be https')

  return z.object({
    PORT: z.coerce.number().int().min(1).max(65535).default(8788),
    HOST: z.string().default('0.0.0.0'),
    DATABASE_URL: devDefault(secret, 'postgres://postgres:postgres@localhost:5432/envited_x'),
    FRONTEND_URL: devDefault(httpsInProduction, 'http://localhost:4202'),

    OIDC_ISSUER_URL: devDefault(httpsInProduction, 'http://localhost:15444'),
    OIDC_CLIENT_ID: devDefault(secret, 'envited-x-dev'),
    OIDC_CLIENT_SECRET: devDefault(secret, 'envited-x-dev-secret'),
    OIDC_REDIRECT_URI: devDefault(httpsInProduction, 'http://localhost:4202/api/auth/callback'),
    SESSION_COOKIE_NAME: z
      .string()
      .regex(/^[\w-]+$/)
      .default('envited_x_session'),
    // hard session expiry: exp = auth_time + SESSION_MAX_SECONDS; capped at 6h
    SESSION_MAX_SECONDS: seconds(300, 21600, 21600),
    // publish/unpublish need a credential presentation younger than this
    FRESH_AUTH_MAX_SECONDS: seconds(30, 900, 300),
    FRESH_PASSKEY_MAX_SECONDS: seconds(30, 900, 360),
    // empty ⇒ ephemeral key per start, refused in production
    JWT_SIGNING_KEY: z.preprocess(emptyAsUndefined, isProduction ? signingKey : signingKey.optional()),

    S3_ENDPOINT: devDefault(url, 'http://localhost:3900'),
    S3_REGION: z.string().min(1).default('garage'),
    S3_BUCKET: z.string().min(1).default('assets'),
    S3_ACCESS_KEY: isProduction ? secret : z.string().default(''),
    S3_SECRET_KEY: isProduction ? secret : z.string().default(''),
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(8 * 1024 ** 3)
      .default(2 * 1024 ** 3),

    // unset FUSEKI_URL ⇒ graph sync disabled
    FUSEKI_URL: z.preprocess(emptyAsUndefined, url.optional()),
    FUSEKI_DATASET: z.preprocess(
      emptyAsUndefined,
      z
        .string()
        .regex(/^[\w-]+$/)
        .default('envited'),
    ),
    FUSEKI_USER: z.preprocess(emptyAsUndefined, z.string().default('admin')),
    FUSEKI_PASSWORD: z.preprocess(emptyAsUndefined, z.string().optional()),
  })
}

export const parseEnv = (env: NodeJS.ProcessEnv) => {
  const isProduction = env.NODE_ENV === 'production'
  const result = envSchema(isProduction).safeParse(env)
  if (!result.success) {
    const issues = result.error.issues.map(issue => `  ${issue.path.join('.')}: ${issue.message}`).join('\n')
    throw new Error(`Invalid environment:\n${issues}`)
  }
  const e = result.data
  return {
    isProduction,
    port: e.PORT,
    host: e.HOST,
    databaseUrl: e.DATABASE_URL,
    frontendUrl: e.FRONTEND_URL,
    oidc: {
      issuerUrl: e.OIDC_ISSUER_URL,
      clientId: e.OIDC_CLIENT_ID,
      clientSecret: e.OIDC_CLIENT_SECRET,
      redirectUri: e.OIDC_REDIRECT_URI,
      sessionCookieName: e.SESSION_COOKIE_NAME,
      sessionMaxSeconds: e.SESSION_MAX_SECONDS,
      freshAuthMaxSeconds: e.FRESH_AUTH_MAX_SECONDS,
      freshPasskeyMaxSeconds: e.FRESH_PASSKEY_MAX_SECONDS,
      signingKey: e.JWT_SIGNING_KEY,
    },
    s3: {
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKey: e.S3_ACCESS_KEY,
      secretKey: e.S3_SECRET_KEY,
    },
    fuseki: {
      url: e.FUSEKI_URL,
      dataset: e.FUSEKI_DATASET,
      user: e.FUSEKI_USER,
      password: e.FUSEKI_PASSWORD,
    },
    maxUploadBytes: e.MAX_UPLOAD_BYTES,
  }
}

export const config = parseEnv(process.env)

export type Config = typeof config
