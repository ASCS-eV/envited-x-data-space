import { ApiError, apiUrl } from './client'

/** Publish/unpublish need a recent login; the API answers `401 { code: 'reauth_required' }` otherwise. */
export const isReauthRequired = (err: unknown): err is ApiError =>
  err instanceof ApiError && err.code === 'reauth_required'

/** Full-page round trip through the OIDC login; the API redirects back to `returnTo` (relative path). */
export const startReauth = (returnTo: string): void => {
  window.location.assign(apiUrl(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`))
}
