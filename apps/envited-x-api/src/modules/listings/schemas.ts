/** OpenAPI (zod) schemas of the public listing API. Keep in sync with views.ts. */
import { z } from '@hono/zod-openapi'

import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT } from './cursor'

export const ErrorSchema = z
  .object({ message: z.string(), code: z.string().optional() })
  .openapi('Error', { example: { message: 'Not found' } })

export const SellerSchema = z
  .object({
    id: z.string().openapi({ description: 'Organization did:web', example: 'did:web:acme.example' }),
    name: z.string(),
    contactEmail: z.string().nullable(),
    website: z.string().nullable(),
  })
  .openapi('Seller')

export const PublicListingSchema = z
  .object({
    id: z.string().openapi({ format: 'uuid' }),
    title: z.string(),
    description: z.string().nullable(),
    license: z.string().openapi({ description: 'Default license text; applies unless negotiated otherwise' }),
    assetSha256: z.string().openapi({ description: 'sha256 (hex) of the asset zip' }),
    assetSizeBytes: z.number().int().nullable(),
    assetType: z.string().nullable().openapi({ description: 'Derived from the JSON-LD domain metadata @type' }),
    format: z.string().nullable(),
    formatVersion: z.string().nullable(),
    seller: SellerSchema,
    status: z.literal('published'),
    publishedAt: z.string().openapi({ format: 'date-time' }),
    updatedAt: z.string().openapi({ format: 'date-time' }),
  })
  .openapi('PublicListing')

export const PublicArtifactSchema = z
  .object({
    path: z.string(),
    mimeType: z.string(),
    url: z.string().openapi({ description: 'Relative to the API base, e.g. /v1/listings/<id>/artifacts/<path>' }),
  })
  .openapi('PublicArtifact')

export const PublicListingDetailSchema = PublicListingSchema.extend({
  metadata: z.record(z.string(), z.unknown()).openapi({
    description:
      'Full JSON-LD listing metadata (title, description, license, assetSha256, asset{manifest,domainMetadata,readme})',
  }),
  artifacts: z.array(PublicArtifactSchema),
}).openapi('PublicListingDetail')

export const ListingPageSchema = z
  .object({ items: z.array(PublicListingSchema), nextCursor: z.string().nullable() })
  .openapi('ListingPage')

export const ListingListQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .optional()
    .openapi({ description: `Page size, clamped to 1..${MAX_PAGE_LIMIT}`, example: DEFAULT_PAGE_LIMIT }),
  cursor: z.string().optional().openapi({ description: 'Opaque `nextCursor` from the previous page' }),
  since: z.iso
    .datetime({ offset: true })
    .optional()
    .openapi({ description: 'Only listings with updatedAt >= since (ISO 8601)' }),
  seller: z.string().optional().openapi({ description: 'Seller organization id (did:web)' }),
})

export const ListingIdParamSchema = z.object({
  id: z.string().openapi({ format: 'uuid', param: { name: 'id', in: 'path' } }),
})
