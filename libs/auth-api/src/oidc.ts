import * as oauth from 'openid-client'

export interface OidcConfig {
  issuerUrl: string
  clientId: string
  clientSecret: string
  redirectUri: string
  scopes: string
  /** e.g. 'login' — force a fresh IdP authentication (fresh auth_time) on every login */
  prompt?: string
}

export interface OidcSession {
  state: string
  codeVerifier: string
  nonce: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
  expires_in?: number
  refresh_token?: string
  id_token?: string
  scope?: string
  /** id_token claims, already signature/nonce/iss/aud-validated by openid-client */
  idTokenClaims?: Record<string, unknown>
}

export const createOidcClient = (config: OidcConfig) => {
  let cached: oauth.Configuration | null = null

  const discover = async () => {
    if (cached) return cached
    const issuer = new URL(config.issuerUrl)
    const opts = process.env.NODE_ENV !== 'production' ? { execute: [oauth.allowInsecureRequests] } : undefined
    cached = await oauth.discovery(
      issuer,
      config.clientId,
      undefined,
      oauth.ClientSecretBasic(config.clientSecret),
      opts,
    )
    return cached
  }

  const authorizationUrl = async (): Promise<{ url: string; session: OidcSession }> => {
    const cfg = await discover()
    const codeVerifier = oauth.randomPKCECodeVerifier()
    const codeChallenge = await oauth.calculatePKCECodeChallenge(codeVerifier)
    const state = oauth.randomState()
    const nonce = oauth.randomNonce()
    const url = oauth.buildAuthorizationUrl(cfg, {
      redirect_uri: config.redirectUri,
      scope: config.scopes,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      ...(config.prompt ? { prompt: config.prompt } : {}),
    })
    return { url: url.toString(), session: { state, codeVerifier, nonce } }
  }

  /**
   * `callbackParams`: the query string the IdP redirected with (code, state,
   * iss, …). Re-based onto the registered redirect URI because behind the
   * proxy the API sees a different origin/path.
   */
  const exchange = async (callbackParams: URLSearchParams, session: OidcSession): Promise<TokenResponse> => {
    const cfg = await discover()
    const currentUrl = new URL(config.redirectUri)
    callbackParams.forEach((value, key) => currentUrl.searchParams.set(key, value))
    const t = await oauth.authorizationCodeGrant(cfg, currentUrl, {
      pkceCodeVerifier: session.codeVerifier,
      expectedNonce: session.nonce,
      expectedState: session.state,
      idTokenExpected: true,
    })
    return {
      access_token: t.access_token,
      token_type: t.token_type,
      expires_in: t.expires_in,
      refresh_token: t.refresh_token,
      id_token: t.id_token,
      scope: t.scope,
      idTokenClaims: t.claims() as Record<string, unknown> | undefined,
    }
  }

  return { authorizationUrl, exchange }
}

/** Unverified payload decode — only for tokens already validated elsewhere. */
export const decodeIdToken = (idToken: string): Record<string, unknown> | null => {
  const parts = idToken.split('.')
  if (parts.length !== 3) return null
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString())
  } catch {
    return null
  }
}
