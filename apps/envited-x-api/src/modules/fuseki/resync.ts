/* eslint-disable no-console */

/**
 * Rebuild Fuseki from Postgres: re-PUT every published listing's graph and drop
 * graphs of unpublished ones. `nx run envited-x-api:fuseki:resync`
 */
import { listing } from '@envited-x-data-space/db'
import { inArray } from 'drizzle-orm'

import { db, pool } from '../../common/database'
import { describeFuseki, fusekiEnabled, syncListingGraph } from './index'

const main = async () => {
  console.log(describeFuseki())
  if (!fusekiEnabled()) return
  const rows = await db
    .select({ id: listing.id })
    .from(listing)
    .where(inArray(listing.status, ['published', 'unpublished']))
  let failed = 0
  for (const row of rows) {
    try {
      await syncListingGraph(row.id)
      console.log(`  reconciled urn:uuid:${row.id}`)
    } catch (error) {
      failed++
      console.warn(`  FAILED ${row.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  console.log(`[fuseki] resync done: ${rows.length - failed}/${rows.length} ok`)
  if (failed) process.exitCode = 1
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => pool.end())
