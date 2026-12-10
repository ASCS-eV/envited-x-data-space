import { type Organization, organization } from '@envited-x-data-space/db'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'

import { db } from '../database'
import { type SessionEnv, requireAdmin, requireSession } from '../middleware/session'

export const profileRoutes = new Hono<SessionEnv>()

profileRoutes.use('*', requireSession)

export const toOrganizationProfile = (row: Organization) => ({
  id: row.id,
  name: row.name,
  contactEmail: row.contactEmail,
  website: row.website,
})

profileRoutes.get('/', async c => {
  const session = c.get('session')
  const [org] = await db.select().from(organization).where(eq(organization.id, session.orgId)).limit(1)
  if (!org) return c.json({ message: 'Organization not found' }, 404)
  return c.json({
    user: { id: session.sub, email: session.email, name: session.name, serviceRole: session.serviceRole },
    organization: toOrganizationProfile(org),
  })
})

// '' clears like null (form inputs)
const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value)

const orgPatchSchema = z
  .object({
    // shown publicly on the org's listings ("Contact provider" mailto)
    contactEmail: z.preprocess(emptyToNull, z.email().max(320).nullable()).optional(),
    website: z
      .preprocess(
        emptyToNull,
        z
          .url({ protocol: /^https?$/ })
          .max(512)
          .nullable(),
      )
      .optional(),
  })
  .refine(data => data.contactEmail !== undefined || data.website !== undefined, { message: 'No fields to update' })

profileRoutes.patch('/organization', requireAdmin, async c => {
  const session = c.get('session')
  const parsed = orgPatchSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success)
    return c.json({ message: 'Invalid body', code: 'invalid_body', issues: parsed.error.issues }, 400)

  const [row] = await db
    .update(organization)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(organization.id, session.orgId))
    .returning()
  if (!row) return c.json({ message: 'Organization not found' }, 404)
  return c.json(toOrganizationProfile(row))
})
