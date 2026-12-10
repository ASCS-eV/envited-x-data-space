import type { Listing, Organization } from '@envited-x-data-space/db'

import { type Manifest, getPublicArtifacts } from '../asset-validation'

export interface ListingMetadataShape {
  title?: string
  description?: string
  license?: string
  assetSha256?: string
  asset?: {
    manifest?: Record<string, unknown>
    domainMetadata?: Record<string, unknown>
    readme?: string
  }
}

const unwrapLdValue = (value: unknown): unknown =>
  value && typeof value === 'object' && '@value' in (value as Record<string, unknown>)
    ? (value as Record<string, unknown>)['@value']
    : value

const findBySuffix = (node: Record<string, unknown> | undefined, suffix: string): unknown =>
  node ? Object.entries(node).find(([key]) => key.endsWith(suffix))?.[1] : undefined

/**
 * Best-effort display facts from the JSON-LD domain metadata (prefix-agnostic:
 * hdmap:, scenario:, … all use the hasDataResourceExtension/hasFormat shape).
 */
export const deriveAssetFacts = (metadata: ListingMetadataShape) => {
  const domain = metadata.asset?.domainMetadata as Record<string, unknown> | undefined
  const type = typeof domain?.['@type'] === 'string' ? (domain['@type'] as string).split(':').pop() ?? null : null
  const extension = findBySuffix(domain, ':hasDataResourceExtension') as Record<string, unknown> | undefined
  const format = findBySuffix(extension, ':hasFormat') as Record<string, unknown> | undefined
  const formatType = unwrapLdValue(findBySuffix(format, ':formatType'))
  const formatVersion = unwrapLdValue(findBySuffix(format, ':version'))
  return {
    assetType: type,
    format: formatType != null ? String(formatType) : null,
    formatVersion: formatVersion != null ? String(formatVersion) : null,
  }
}

/** Archive-relative path usable as an object-key suffix / URL (no traversal, no absolute). */
export const isSafeArtifactPath = (path: string) =>
  path.length > 0 &&
  path.length <= 1024 &&
  !path.startsWith('/') &&
  !path.includes('\\') &&
  // eslint-disable-next-line no-control-regex
  !/[\u0000-\u001f]/.test(path) &&
  path.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..')

export const publicArtifactKey = (listingId: string, path: string) => `assets/${listingId}/public/${path}`

export const artifactUrl = (listingId: string, path: string) =>
  `/v1/listings/${listingId}/artifacts/${path.split('/').map(encodeURIComponent).join('/')}`

/** Manifest of a listing: published metadata first, validation output as fallback. */
export const listingManifest = (row: Listing): Manifest | null => {
  const fromMetadata = (row.metadataJson as ListingMetadataShape | null)?.asset?.manifest
  const fromExtracted = (row.extractedMetadata as { manifest?: unknown } | null)?.manifest
  return ((fromMetadata ?? fromExtracted) as Manifest | undefined) ?? null
}

export const listingPublicArtifacts = (row: Listing) => {
  const manifest = listingManifest(row)
  if (!manifest) return []
  try {
    return getPublicArtifacts(manifest).filter(a => isSafeArtifactPath(a.path))
  } catch {
    return []
  }
}

const iso = (date: Date | null) => (date ? date.toISOString() : null)

export const toPublicListing = (row: Listing, org: Organization) => ({
  id: row.id,
  title: row.title ?? '',
  description: row.description,
  license: row.license ?? '',
  assetSha256: row.assetSha256,
  assetSizeBytes: row.assetSizeBytes,
  ...deriveAssetFacts((row.metadataJson ?? {}) as ListingMetadataShape),
  seller: { id: org.id, name: org.name, contactEmail: org.contactEmail, website: org.website },
  status: 'published' as const,
  publishedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

export const toPublicListingDetail = (row: Listing, org: Organization) => ({
  ...toPublicListing(row, org),
  metadata: (row.metadataJson ?? {}) as Record<string, unknown>,
  artifacts: listingPublicArtifacts(row).map(a => ({
    path: a.path,
    mimeType: a.mimeType,
    url: artifactUrl(row.id, a.path),
  })),
})

type ValidationResult = { error: string; errors: string[] }

export const toMyListing = (row: Listing) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  license: row.license,
  status: row.status,
  assetSha256: row.assetSha256,
  assetSizeBytes: row.assetSizeBytes,
  validationResult: (row.validationResult as ValidationResult | null) ?? null,
  publishedAt: iso(row.publishedAt),
  unpublishedAt: iso(row.unpublishedAt),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})
