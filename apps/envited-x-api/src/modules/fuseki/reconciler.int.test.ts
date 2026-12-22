import { listing, organization } from '@envited-x-data-space/db'
import { eq } from 'drizzle-orm'

import { db, pool } from '../../common/database'
import { createGraphReconciler } from './index'

const defer = () => {
  let resolve!: () => void
  const promise = new Promise<void>(r => (resolve = r))
  return { promise, resolve }
}

const orgId = 'did:web:graph-tests.example'
let id: string

beforeEach(async () => {
  await db.insert(organization).values({ id: orgId, name: 'Graph tests' }).onConflictDoNothing()
  const [row] = await db
    .insert(listing)
    .values({
      sellerOrgId: orgId,
      assetObjectKey: 'test.zip',
      assetSha256: 'test',
      status: 'published',
      metadataJson: { title: 'Current metadata' },
    })
    .returning()
  id = row.id
})
afterEach(async () => {
  await db.delete(listing).where(eq(listing.sellerOrgId, orgId))
  await db.delete(organization).where(eq(organization.id, orgId))
})
afterAll(() => pool.end())

describe('graph reconciliation across independent writers', () => {
  it('reads current state after another writer releases the database lock', async () => {
    const started = defer()
    const release = defer()
    const calls: string[] = []
    const graph = {
      put: async () => {
        calls.push('put:start')
        started.resolve()
        await release.promise
        calls.push('put:end')
      },
      del: async () => {
        calls.push('delete')
      },
    }
    const api = createGraphReconciler(db, graph)
    const repair = createGraphReconciler(db, graph)
    const publish = api.reconcile(id)
    await started.promise
    // A repair already holding this ID must load state after it gets the lock.
    const resync = repair.reconcile(id)
    try {
      // Wait for the second connection to block, rather than relying on scheduling.
      let waiting = false
      for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
        const result = await pool.query<{ waiting: boolean }>(
          `SELECT EXISTS (
            SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
              AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          ) AS waiting`,
        )
        waiting = result.rows[0].waiting
        if (!waiting) await new Promise(resolve => setTimeout(resolve, 10))
      }
      expect(waiting).toBe(true)
      await db.update(listing).set({ status: 'unpublished' }).where(eq(listing.id, id))
    } finally {
      release.resolve()
      await Promise.all([publish, resync])
    }
    expect(calls).toEqual(['put:start', 'put:end', 'delete'])
  })

  it('releases the lock after failure and lets another writer repair the graph', async () => {
    const failing = createGraphReconciler(db, {
      put: async () => {
        throw new Error('graph offline')
      },
      del: async () => undefined,
    })
    await expect(failing.reconcile(id)).rejects.toThrow('graph offline')
    const put = jest.fn(async () => undefined)
    const repair = createGraphReconciler(db, { put, del: async () => undefined })
    await repair.reconcile(id)
    expect(put).toHaveBeenCalledWith(id, { title: 'Current metadata' })
  })

  it('deletes graphs whose listings no longer exist', async () => {
    await db.delete(listing).where(eq(listing.id, id))
    const del = jest.fn(async () => undefined)
    await createGraphReconciler(db, { put: async () => undefined, del }).reconcile(id)
    expect(del).toHaveBeenCalledWith(id)
  })
})
