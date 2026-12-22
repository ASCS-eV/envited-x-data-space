import { OpenAPIHono } from '@hono/zod-openapi'
import type { MiddlewareHandler } from 'hono'
import { cors } from 'hono/cors'
import { prettyJSON } from 'hono/pretty-json'

import { config } from './common/config'
import { ownOriginOnly } from './common/middleware/origin'
import { authRoutes } from './common/routes/auth.routes'
import { listingsRoutes } from './common/routes/listings.routes'
import { profileRoutes } from './common/routes/profile.routes'

const app = new OpenAPIHono()

// Prod is single-origin (proxy) → no CORS needed. FRONTEND_URL gets credentialed
// CORS for LAN/cross-origin dev; the public read API is open to any origin (GET only).
const frontendCors = cors({ origin: config.frontendUrl, credentials: true })
const publicCors = cors({ origin: '*', allowMethods: ['GET', 'HEAD', 'OPTIONS'] })
const isPublicPath = (path: string) =>
  path === '/openapi.json' || path === '/v1/listings' || path.startsWith('/v1/listings/')

const corsPolicy: MiddlewareHandler = (c, next) => {
  if (c.req.header('origin') === config.frontendUrl) return frontendCors(c, next)
  if (isPublicPath(c.req.path)) return publicCors(c, next)
  return next()
}

app.use('*', corsPolicy)
app.use('*', ownOriginOnly(config.frontendUrl))
app.use(prettyJSON({ space: 2 }))

app.get('/', c => c.text('envited-x-api is running'))
app.get('/health', c => c.json({ ok: true }))

app.route('/auth', authRoutes)
app.route('/profile', profileRoutes)
app.route('/v1/listings', listingsRoutes)

app.openAPIRegistry.registerComponent('securitySchemes', 'sessionCookie', {
  type: 'apiKey',
  in: 'cookie',
  name: config.oidc.sessionCookieName,
})
for (const [method, path, summary] of [
  ['get', '/auth/login', 'Start OIDC login (query returnTo=/relative/path); redirects to the IdP'],
  ['get', '/auth/callback', 'OIDC redirect target; sets the session cookie, redirects to the SPA'],
  ['post', '/auth/logout', 'Clear the session cookie'],
  ['get', '/profile', 'Session user + organization'],
  ['patch', '/profile/organization', 'Update contactEmail / website (org admin)'],
] as const) {
  app.openAPIRegistry.registerPath({
    method,
    path,
    tags: [path.split('/')[1]],
    summary,
    responses: { 200: { description: 'OK' } },
  })
}

app.doc('/openapi.json', {
  openapi: '3.0.0',
  info: {
    title: 'ENVITED-X API',
    version: '1.0.0',
    description:
      'Public, read-only listing catalog (open CORS) plus session-authenticated provider routes. ' +
      'Errors are `{ message, code? }`.',
  },
  // public base: the web origin proxies /api/* → API (prefix stripped)
  servers: [{ url: '/api' }],
})

app.notFound(c => c.json({ message: 'Not found' }, 404))

app.onError((err, c) => {
  // eslint-disable-next-line no-console
  console.error('[app] Unhandled error:', err)
  return c.json({ message: 'Internal Server Error' }, 500)
})

export default app
