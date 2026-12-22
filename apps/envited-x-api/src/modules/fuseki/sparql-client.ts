/**
 * Minimal Fuseki Graph Store Protocol client (ported from the former indexer).
 */
import { config } from '../../common/config'

// publish/unpublish await the sync — never hang a request on a stuck triple store
const TIMEOUT_MS = 5000

export const fusekiEnabled = (): boolean => Boolean(config.fuseki.url)

const dataEndpoint = (graphIri: string): URL => {
  if (!config.fuseki.url) throw new Error('FUSEKI_URL not set')
  const url = new URL(`${config.fuseki.url.replace(/\/$/, '')}/${config.fuseki.dataset}/data`)
  url.searchParams.set('graph', graphIri)
  return url
}

const auth = (): Record<string, string> => {
  const { user, password } = config.fuseki
  if (!password) return {}
  return { authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` }
}

export const putGraphTurtle = async (graphIri: string, turtle: string): Promise<void> => {
  const res = await fetch(dataEndpoint(graphIri), {
    method: 'PUT',
    headers: { 'content-type': 'text/turtle', ...auth() },
    body: turtle,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Fuseki PUT failed: ${res.status} ${await res.text()}`)
}

/** Idempotent: a missing graph (404) counts as deleted. */
export const deleteGraph = async (graphIri: string): Promise<void> => {
  const res = await fetch(dataEndpoint(graphIri), {
    method: 'DELETE',
    headers: auth(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok && res.status !== 404) throw new Error(`Fuseki DELETE failed: ${res.status} ${await res.text()}`)
}
