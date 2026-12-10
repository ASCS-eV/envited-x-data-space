import type { PublishInput } from './api/types'

/** Publish/unpublish interrupted by a reauth round trip, replayed on return (`?resume=1`). */
export type PendingAction =
  | { listingId: string; action: 'publish'; form: PublishInput }
  | { listingId: string; action: 'unpublish' }

const STORAGE_KEY = 'envited-x:pending-action'

export const savePendingAction = (pending: PendingAction): void => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending))
  } catch {
    // storage unavailable — the user just has to retry manually
  }
}

const isPublishInput = (v: unknown): v is PublishInput => {
  if (!v || typeof v !== 'object') return false
  const form = v as Record<string, unknown>
  return (
    typeof form.title === 'string' &&
    typeof form.license === 'string' &&
    (form.description === undefined || typeof form.description === 'string')
  )
}

const parse = (raw: string | null): PendingAction | null => {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Record<string, unknown>
    if (!v || typeof v.listingId !== 'string') return null
    if (v.action === 'unpublish') return { listingId: v.listingId, action: 'unpublish' }
    if (v.action === 'publish' && isPublishInput(v.form)) {
      const { title, description, license } = v.form
      return { listingId: v.listingId, action: 'publish', form: { title, description, license } }
    }
    return null
  } catch {
    return null
  }
}

/** Read and clear in one go, so a reload never replays the action twice. Malformed entries are dropped. */
export const takePendingAction = (): PendingAction | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    sessionStorage.removeItem(STORAGE_KEY)
    return parse(raw)
  } catch {
    return null
  }
}
