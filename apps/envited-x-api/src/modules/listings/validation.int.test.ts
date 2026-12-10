import { listing, organization } from '@envited-x-data-space/db'
import { eq } from 'drizzle-orm'

import { db, pool } from '../../common/database'
import { claimValidation, finishValidation } from './validation'

const orgId = 'did:web:validation-tests.example'
let id: string
const current = async () => (await db.select().from(listing).where(eq(listing.id, id)))[0]
const claim = async () => {
  const run = await claimValidation(id)
  if (!run) throw new Error('Expected validation claim')
  return run
}

beforeEach(async () => {
  await db.insert(organization).values({ id: orgId, name: 'Validation tests' }).onConflictDoNothing()
  const [row] = await db
    .insert(listing)
    .values({
      sellerOrgId: orgId,
      assetObjectKey: 'test.zip',
      assetSha256: 'test',
    })
    .returning()
  id = row.id
})
afterEach(async () => {
  await db.delete(listing).where(eq(listing.sellerOrgId, orgId))
  await db.delete(organization).where(eq(organization.id, orgId))
})
afterAll(() => pool.end())

describe('validation run ownership', () => {
  it('ignores a superseded result while the latest check is still running', async () => {
    const old = await claim()
    const latest = await claim()
    await finishValidation(id, old, { status: 'validated', validationResult: null })
    expect(await current()).toMatchObject({ status: 'checking', validationRunId: latest })
    await finishValidation(id, latest, { status: 'rejected', validationResult: { error: 'invalid' } })
    expect(await current()).toMatchObject({ status: 'rejected', validationRunId: null })
  })

  it.each(['validated', 'rejected'] as const)('ignores delayed %s after publication', async status => {
    const old = await claim()
    const latest = await claim()
    await finishValidation(id, latest, { status: 'validated', validationResult: null })
    await db.update(listing).set({ status: 'published' }).where(eq(listing.id, id))
    await finishValidation(id, old, { status, validationResult: null })
    expect(await current()).toMatchObject({ status: 'published', validationRunId: null })
    expect(await claimValidation(id)).toBeNull()
  })

  it('cannot claim a check after a listing has become validated', async () => {
    const run = await claim()
    await finishValidation(id, run, { status: 'validated', validationResult: null })
    expect(await claimValidation(id)).toBeNull()
  })
})
