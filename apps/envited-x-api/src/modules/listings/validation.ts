import { type NewListing, listing } from '@envited-x-data-space/db'
import { and, eq, inArray, lt } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '../../common/database'
import { RECHECKABLE_STATUSES } from './state'

/** Atomically supersede an eligible check before doing any asynchronous work. */
export const claimValidation = async (listingId: string): Promise<string | null> => {
  const runId = randomUUID()
  const [claimed] = await db
    .update(listing)
    .set({ status: 'checking', validationRunId: runId, updatedAt: new Date() })
    .where(and(eq(listing.id, listingId), inArray(listing.status, [...RECHECKABLE_STATUSES])))
    .returning({ id: listing.id })
  return claimed ? runId : null
}

type ValidationOutcome = {
  status: 'validated' | 'rejected'
  validationResult: NewListing['validationResult']
  extractedMetadata?: NewListing['extractedMetadata']
}

/** A superseded worker cannot overwrite a newer result or publication. */
export const finishValidation = async (listingId: string, runId: string, outcome: ValidationOutcome) => {
  await db
    .update(listing)
    .set({ ...outcome, validationRunId: null, updatedAt: new Date() })
    .where(and(eq(listing.id, listingId), eq(listing.status, 'checking'), eq(listing.validationRunId, runId)))
}

const inFlight = new Set<Promise<unknown>>()

/** Keeps a fire-and-forget validation visible to shutdown, so a deploy can wait for it. */
export const trackValidation = (run: Promise<unknown>): void => {
  inFlight.add(run)
  void run.catch(() => undefined).finally(() => inFlight.delete(run))
}

/** Waits for running validations, at most `timeoutMs`. Resolves true when all finished. */
export const drainValidations = async (timeoutMs: number): Promise<boolean> => {
  if (inFlight.size === 0) return true
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<false>(resolve => (timer = setTimeout(() => resolve(false), timeoutMs)))
  const done = Promise.allSettled([...inFlight]).then(() => true as const)
  const finished = await Promise.race([done, timeout])
  clearTimeout(timer)
  return finished
}

/**
 * A process that died mid-check leaves the row in 'checking' with nobody to finish it. Hand such
 * rows back as 'uploaded' (rechecked by the owner) once they are older than any real run.
 */
export const releaseStaleChecks = async (olderThanMs: number): Promise<number> => {
  const released = await db
    .update(listing)
    .set({ status: 'uploaded', validationRunId: null, updatedAt: new Date() })
    .where(and(eq(listing.status, 'checking'), lt(listing.updatedAt, new Date(Date.now() - olderThanMs))))
    .returning({ id: listing.id })
  return released.length
}
