/**
 * Fuseki writer: published listing metadata → named graph urn:uuid:<listingId>.
 * Postgres stays authoritative; disabled (no-op) when FUSEKI_URL is unset.
 *
 * The graph is a projection of the listing row. It is never written from request
 * arguments: `reconcileListingGraph` re-reads the row and PUTs or DELETEs to match,
 * and writers in every process share a per-listing Postgres lock.
 */
import { listing } from '@envited-x-data-space/db'
import { eq, sql } from 'drizzle-orm'

import { config } from '../../common/config'
import { type Db, db } from '../../common/database'
import { jsonLdToTurtle } from './json-ld-to-turtle'
import { deleteGraph, fusekiEnabled, putGraphTurtle } from './sparql-client'

export { fusekiEnabled }

export const listingGraphIri = (listingId: string) => `urn:uuid:${listingId}`

/** Low-level helpers (tests, tooling). Request handlers use reconcileListingGraph instead. */
export const putListingGraph = async (listingId: string, jsonld: unknown): Promise<void> => {
  if (!fusekiEnabled()) return
  await putGraphTurtle(listingGraphIri(listingId), await jsonLdToTurtle(jsonld))
}

export const deleteListingGraph = async (listingId: string): Promise<void> => {
  if (!fusekiEnabled()) return
  await deleteGraph(listingGraphIri(listingId))
}

/**
 * API instances and the repair command share a transaction-scoped Postgres lock.
 * Read only after acquiring it; hold it until the graph write completes. The
 * transaction pins the connection and releases the lock on success or failure.
 * Errors propagate so repair can report failure; request handlers catch them.
 */
export const createGraphReconciler = (database: Db, graph = { put: putListingGraph, del: deleteListingGraph }) => ({
  reconcile: (listingId: string): Promise<void> =>
    database.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`fuseki:${listingId}`}, 0))`)
      const [state] = await tx
        .select({ status: listing.status, metadataJson: listing.metadataJson })
        .from(listing)
        .where(eq(listing.id, listingId))
        .limit(1)
      if (state?.status === 'published' && state.metadataJson) await graph.put(listingId, state.metadataJson)
      else await graph.del(listingId)
    }),
})

const reconciler = createGraphReconciler(db)

/** Strict sync for repair tooling. Disabled when FUSEKI_URL is unset. */
export const syncListingGraph = (listingId: string): Promise<void> =>
  fusekiEnabled() ? reconciler.reconcile(listingId) : Promise.resolve()

/** Request path: Postgres publication succeeds even when the graph store is down. */
export const reconcileListingGraph = async (listingId: string): Promise<void> => {
  try {
    await syncListingGraph(listingId)
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn(`[fuseki] reconcile ${listingId} failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export const describeFuseki = () =>
  config.fuseki.url
    ? `[fuseki] graph sync → ${config.fuseki.url}/${config.fuseki.dataset}`
    : '[fuseki] FUSEKI_URL unset — graph sync disabled'
