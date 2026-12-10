import { type NewListing, listing } from '@envited-x-data-space/db'
import { and, eq, inArray } from 'drizzle-orm'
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
