import { createMiddleware } from 'hono/factory'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const OWN_FETCH_SITES = new Set(['same-origin', 'none'])

/**
 * CSRF defence on top of SameSite=Lax: a state-changing request must come from the SPA's origin.
 * Browsers send `Origin` on every cross-site POST/PATCH/DELETE; without it, `Sec-Fetch-Site` decides.
 * A request with neither header is not from a browser, so it cannot ride a victim's cookie.
 */
export const isForeignRequest = (
  method: string,
  headers: { origin?: string; secFetchSite?: string },
  ownOrigin: string,
): boolean => {
  if (SAFE_METHODS.has(method.toUpperCase())) return false
  if (headers.origin !== undefined) return headers.origin !== ownOrigin
  const site = headers.secFetchSite?.toLowerCase()
  return site !== undefined && !OWN_FETCH_SITES.has(site)
}

export const ownOriginOnly = (frontendUrl: string) => {
  const ownOrigin = new URL(frontendUrl).origin
  return createMiddleware(async (c, next): Promise<Response | void> => {
    const foreign = isForeignRequest(
      c.req.method,
      { origin: c.req.header('origin'), secFetchSite: c.req.header('sec-fetch-site') },
      ownOrigin,
    )
    if (foreign) return c.json({ message: 'Forbidden: cross-origin request', code: 'foreign_origin' }, 403)
    await next()
  })
}
