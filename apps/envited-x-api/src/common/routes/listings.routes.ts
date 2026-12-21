import { type Listing, type ListingStatus, listing, organization } from '@envited-x-data-space/db'
import { OpenAPIHono, createRoute, z as zo } from '@hono/zod-openapi'
import { type SQL, and, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import { bodyLimit } from 'hono/body-limit'
import { stream } from 'hono/streaming'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'

import {
  type Manifest,
  getPublicArtifacts,
  readArtifactFromZip,
  validateAssetZip,
} from '../../modules/asset-validation'
import { reconcileListingGraph } from '../../modules/fuseki'
import { buildListingMetadata } from '../../modules/listing-metadata'
import {
  PUBLISHABLE_STATUSES,
  UNPUBLISHABLE_STATUSES,
  canRecheck,
  clampLimit,
  decodeCursor,
  encodeCursor,
  isSafeArtifactPath,
  listingPublicArtifacts,
  publicArtifactKey,
  toMyListing,
  toPublicListing,
  toPublicListingDetail,
} from '../../modules/listings'
import {
  ErrorSchema,
  ListingIdParamSchema,
  ListingListQuerySchema,
  ListingPageSchema,
  PublicListingDetailSchema,
} from '../../modules/listings/schemas'
import { claimValidation, finishValidation, trackValidation } from '../../modules/listings/validation'
import { config } from '../config'
import { db } from '../database'
import { type SessionEnv, requireAdmin, requireFreshAuth, requireSession } from '../middleware/session'
import { getObjectStream, putObject } from '../storage'

export const listingsRoutes = new OpenAPIHono<SessionEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json({ message: 'Invalid request', code: 'invalid_request', issues: result.error.issues }, 400)
    }
    return undefined
  },
})

const isUuid = (id: string) => z.uuid().safeParse(id).success
const notFound = { message: 'Not found' } as const
const invalidState = (action: string, status: string) => ({
  message: `Cannot ${action} listing in status '${status}'`,
  code: 'invalid_state',
})

const ownListing = async (id: string, orgId: string): Promise<Listing | null> => {
  if (!isUuid(id)) return null
  const [row] = await db.select().from(listing).where(eq(listing.id, id)).limit(1)
  return row && row.sellerOrgId === orgId ? row : null
}

const publishedWithOrg = async (id: string) => {
  if (!isUuid(id)) return null
  const [row] = await db
    .select()
    .from(listing)
    .innerJoin(organization, eq(listing.sellerOrgId, organization.id))
    .where(and(eq(listing.id, id), eq(listing.status, 'published')))
    .limit(1)
  return row ?? null
}

const safeFilename = (name: string) => name.replace(/[^\w.-]+/g, '_').slice(0, 120) || 'asset'

// ---------------------------------------------------------------- public

const errorResponse = (description: string) => ({
  content: { 'application/json': { schema: ErrorSchema } },
  description,
})

const listRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['listings'],
  summary: 'Published listings (keyset-paginated, newest first)',
  request: { query: ListingListQuerySchema },
  responses: {
    200: { content: { 'application/json': { schema: ListingPageSchema } }, description: 'A page of listings' },
    400: errorResponse('Invalid query or cursor'),
  },
})

listingsRoutes.openapi(listRoute, async c => {
  const { limit: rawLimit, cursor: rawCursor, since, seller } = c.req.valid('query')
  const limit = clampLimit(rawLimit)
  const cursor = rawCursor ? decodeCursor(rawCursor) : null
  if (rawCursor && !cursor) return c.json({ message: 'Invalid cursor', code: 'invalid_cursor' }, 400)

  const where: SQL[] = [eq(listing.status, 'published')]
  if (seller) where.push(eq(listing.sellerOrgId, seller))
  if (since) where.push(gte(listing.updatedAt, new Date(since)))
  if (cursor) {
    where.push(
      sql`(${listing.publishedAt}, ${listing.id}) < (${cursor.publishedAt.toISOString()}::timestamptz, ${
        cursor.id
      }::uuid)`,
    )
  }

  const rows = await db
    .select()
    .from(listing)
    .innerJoin(organization, eq(listing.sellerOrgId, organization.id))
    .where(and(...where))
    .orderBy(desc(listing.publishedAt), desc(listing.id))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page[page.length - 1]?.listing
  const nextCursor =
    rows.length > limit && last?.publishedAt ? encodeCursor({ publishedAt: last.publishedAt, id: last.id }) : null
  return c.json({ items: page.map(r => toPublicListing(r.listing, r.organization)), nextCursor }, 200)
})

// ---------------------------------------------------------------- own org (registered before /:id)

listingsRoutes.get('/mine', requireSession, async c => {
  const session = c.get('session')
  const rows = await db
    .select()
    .from(listing)
    .where(eq(listing.sellerOrgId, session.orgId))
    .orderBy(desc(listing.createdAt))
  return c.json(rows.map(toMyListing))
})

const detailRoute = createRoute({
  method: 'get',
  path: '/{id}',
  tags: ['listings'],
  summary: 'Published listing detail incl. JSON-LD metadata and public artifacts',
  request: { params: ListingIdParamSchema },
  responses: {
    200: { content: { 'application/json': { schema: PublicListingDetailSchema } }, description: 'Listing detail' },
    404: errorResponse('Unknown or unpublished listing'),
  },
})

listingsRoutes.openapi(detailRoute, async c => {
  const row = await publishedWithOrg(c.req.valid('param').id)
  if (!row) return c.json(notFound, 404)
  return c.json(toPublicListingDetail(row.listing, row.organization), 200)
})

/**
 * Copy manifest-declared isPublic files out of the archive into their own
 * objects, so the public artifact route can stream them without touching the
 * (potentially huge) zip. Best-effort: a failed copy only 404s that artifact.
 */
const extractPublicArtifacts = async (listingId: string, zip: Buffer, manifest: Manifest) => {
  for (const artifact of getPublicArtifacts(manifest)) {
    if (!isSafeArtifactPath(artifact.path)) continue
    try {
      const data = await readArtifactFromZip(zip, artifact.path)
      await putObject(publicArtifactKey(listingId, artifact.path), data, artifact.mimeType)
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn(
        `public artifact extraction failed (${listingId} ${artifact.path}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }
}

/** Async quality check, started from upload/recheck handlers; tracked so shutdown can drain it. */
const runValidation = async (listingId: string, runId: string, loadZip: () => Promise<Buffer>) => {
  const update = (outcome: Parameters<typeof finishValidation>[2]) => finishValidation(listingId, runId, outcome)
  try {
    const zip = await loadZip()
    const result = await validateAssetZip(zip)
    if (result.isValid) {
      // artifacts first: once 'validated' the listing can be published and its artifacts linked
      if (result.data) await extractPublicArtifacts(listingId, zip, result.data.manifest)
      await update({ status: 'validated', extractedMetadata: result.data, validationResult: null })
    } else {
      await update({ status: 'rejected', validationResult: { error: result.error, errors: result.errors ?? [] } })
    }
  } catch (error) {
    await update({
      status: 'rejected',
      validationResult: {
        error: 'Internal validation error',
        errors: [error instanceof Error ? error.message : String(error)],
      },
    }).catch(() => undefined)
  }
}

listingsRoutes.post(
  '/',
  requireSession,
  requireAdmin,
  bodyLimit({
    maxSize: config.maxUploadBytes,
    onError: c => c.json({ message: 'Upload exceeds size limit', code: 'too_large' }, 413),
  }),
  async c => {
    const session = c.get('session')
    const body = await c.req.parseBody()
    const file = body['file']
    if (!(file instanceof File)) {
      return c.json({ message: 'Multipart field "file" (asset zip) required', code: 'invalid_body' }, 400)
    }

    const zip = Buffer.from(await file.arrayBuffer())
    const id = randomUUID()
    const key = `assets/${id}.zip`
    const sha256 = createHash('sha256').update(zip).digest('hex')

    await putObject(key, zip, 'application/zip')
    const [row] = await db
      .insert(listing)
      .values({
        id,
        sellerOrgId: session.orgId,
        assetObjectKey: key,
        assetSha256: sha256,
        assetSizeBytes: zip.byteLength,
        status: 'uploaded',
      })
      .returning()

    const runId = await claimValidation(id)
    if (runId) trackValidation(runValidation(id, runId, async () => zip))

    return c.json({ id: row.id, status: row.status }, 201)
  },
)

listingsRoutes.post('/:id/recheck', requireSession, requireAdmin, async c => {
  const row = await ownListing(c.req.param('id'), c.get('session').orgId)
  if (!row) return c.json(notFound, 404)
  if (!canRecheck(row.status)) return c.json(invalidState('recheck', row.status), 409)

  const runId = await claimValidation(row.id)
  if (!runId) return c.json(invalidState('recheck', 'changed concurrently'), 409)
  trackValidation(
    runValidation(row.id, runId, async () => {
      const { stream: body } = await getObjectStream(row.assetObjectKey)
      const chunks: Buffer[] = []
      for await (const chunk of body) chunks.push(Buffer.from(chunk))
      return Buffer.concat(chunks)
    }),
  )

  return c.json({ id: row.id, status: 'checking' }, 202)
})

const publishBody = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).nullish(),
  license: z.string().trim().min(1).max(100_000),
})

/** Guarded transition: the WHERE on status makes concurrent publish/unpublish race-safe. */
const transition = async (id: string, from: readonly ListingStatus[], values: Partial<typeof listing.$inferInsert>) => {
  const [row] = await db
    .update(listing)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(listing.id, id), inArray(listing.status, [...from])))
    .returning()
  return row ?? null
}

listingsRoutes.post('/:id/publish', requireSession, requireAdmin, requireFreshAuth, async c => {
  const session = c.get('session')
  const row = await ownListing(c.req.param('id'), session.orgId)
  if (!row) return c.json(notFound, 404)

  const body = publishBody.safeParse(await c.req.json().catch(() => null))
  if (!body.success) {
    return c.json({ message: 'Invalid body', code: 'invalid_body', issues: body.error.issues }, 400)
  }
  if (!PUBLISHABLE_STATUSES.includes(row.status)) return c.json(invalidState('publish', row.status), 409)

  const description = body.data.description || null
  const metadata = buildListingMetadata({
    listingId: row.id,
    title: body.data.title,
    description,
    assetSha256: row.assetSha256,
    license: body.data.license,
    sellerOrgId: row.sellerOrgId,
    extractedMetadata: row.extractedMetadata,
  })
  const updated = await transition(row.id, PUBLISHABLE_STATUSES, {
    title: body.data.title,
    description,
    license: body.data.license,
    metadataJson: metadata,
    status: 'published',
    publishedBy: session.sub,
    publishedAt: new Date(),
    unpublishedAt: null,
  })
  if (!updated) return c.json(invalidState('publish', 'changed concurrently'), 409)

  await reconcileListingGraph(updated.id)
  return c.json(toMyListing(updated))
})

listingsRoutes.post('/:id/unpublish', requireSession, requireAdmin, requireFreshAuth, async c => {
  const row = await ownListing(c.req.param('id'), c.get('session').orgId)
  if (!row) return c.json(notFound, 404)
  if (!UNPUBLISHABLE_STATUSES.includes(row.status)) return c.json(invalidState('unpublish', row.status), 409)

  const updated = await transition(row.id, UNPUBLISHABLE_STATUSES, {
    status: 'unpublished',
    unpublishedAt: new Date(),
  })
  if (!updated) return c.json(invalidState('unpublish', 'changed concurrently'), 409)

  await reconcileListingGraph(updated.id)
  return c.json(toMyListing(updated))
})

/** Asset download: seller org members only — access for others is negotiated off-platform. */
listingsRoutes.get('/:id/download', requireSession, async c => {
  const session = c.get('session')
  const id = c.req.param('id')
  if (!isUuid(id)) return c.json(notFound, 404)
  const [row] = await db.select().from(listing).where(eq(listing.id, id)).limit(1)
  if (!row) return c.json(notFound, 404)
  if (row.sellerOrgId !== session.orgId) {
    return c.json({ message: 'Only the providing organization can download this asset', code: 'forbidden' }, 403)
  }

  const { stream: body, contentLength } = await getObjectStream(row.assetObjectKey)
  c.header('Content-Type', 'application/zip')
  c.header('Content-Disposition', `attachment; filename="${safeFilename(row.title ?? row.id)}.zip"`)
  if (contentLength) c.header('Content-Length', String(contentLength))
  return stream(c, async s => {
    for await (const chunk of body) await s.write(chunk)
  })
})

/**
 * Public artifact of a published listing. Serves ONLY paths the manifest marks
 * accessRole isPublic (previews, docs, reports). Only images render inline;
 * anything else downloads — never trust uploaded content to execute on this origin.
 */
listingsRoutes.get('/:id/artifacts/*', async c => {
  const marker = '/artifacts/'
  let relPath: string
  try {
    relPath = decodeURIComponent(c.req.path.slice(c.req.path.indexOf(marker) + marker.length))
  } catch {
    return c.json(notFound, 404)
  }
  if (!isSafeArtifactPath(relPath)) return c.json(notFound, 404)

  const row = await publishedWithOrg(c.req.param('id'))
  if (!row) return c.json(notFound, 404)
  const artifact = listingPublicArtifacts(row.listing).find(a => a.path === relPath)
  if (!artifact) return c.json(notFound, 404)

  try {
    const { stream: body, contentLength } = await getObjectStream(publicArtifactKey(row.listing.id, artifact.path))
    const inline = artifact.mimeType.startsWith('image/')
    const filename = safeFilename(artifact.path.split('/').pop() ?? 'artifact')
    c.header('Content-Type', inline ? artifact.mimeType : 'application/octet-stream')
    c.header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`)
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Content-Security-Policy', "sandbox; default-src 'none'")
    c.header('Cache-Control', 'public, max-age=86400')
    if (contentLength) c.header('Content-Length', String(contentLength))
    return stream(c, async s => {
      for await (const chunk of body) await s.write(chunk)
    })
  } catch {
    // object missing (extraction failed) — nothing to serve
    return c.json(notFound, 404)
  }
})

// ---------------------------------------------------------------- OpenAPI listing of non-zod routes

const listed = (
  method: 'get' | 'post',
  path: string,
  summary: string,
  responses: Record<string, string>,
  security = true,
) =>
  listingsRoutes.openAPIRegistry.registerPath({
    method,
    path,
    tags: ['listings'],
    summary,
    ...(security ? { security: [{ sessionCookie: [] }] } : {}),
    ...(path.includes('{id}') ? { request: { params: ListingIdParamSchema } } : {}),
    responses: Object.fromEntries(Object.entries(responses).map(([code, description]) => [code, { description }])),
  })

listingsRoutes.openAPIRegistry.registerPath({
  method: 'get',
  path: '/{id}/artifacts/{path}',
  tags: ['listings'],
  summary: 'Public (manifest isPublic) artifact of a published listing; images inline, else attachment',
  request: {
    params: zo.object({
      id: zo.string().openapi({ format: 'uuid', param: { name: 'id', in: 'path' } }),
      path: zo
        .string()
        .openapi({ param: { name: 'path', in: 'path' }, description: 'Archive path, segments URL-encoded' }),
    }),
  },
  responses: { 200: { description: 'Artifact bytes' }, 404: { description: 'Not found' } },
})
listed('get', '/mine', "Own organization's listings, all statuses", { 200: 'MyListing[]', 401: 'No session' })
listed('post', '/', 'Upload asset zip (multipart `file`), org admin', { 201: '{ id, status }', 403: 'Not admin' })
listed('post', '/{id}/recheck', 'Re-run validation, org admin', { 202: 'Checking', 409: 'Wrong state' })
listed(
  'post',
  '/{id}/publish',
  'Publish, org admin + recent sign-in (see FRESH_AUTH_MAX_SECONDS). Body { title, description?, license }',
  {
    200: 'MyListing',
    401: 'No session / reauth_required',
    409: 'Wrong state',
  },
)
listed('post', '/{id}/unpublish', 'Unpublish, org admin + recent sign-in (see FRESH_AUTH_MAX_SECONDS)', {
  200: 'MyListing',
  401: 'No session / reauth_required',
  409: 'Wrong state',
})
listed('get', '/{id}/download', 'Download asset zip, seller org members', { 200: 'application/zip', 403: 'Other org' })
