/** API contract types (see docs/api-contract.md). */

/** The person's ENVITED-X role, granted by their organisation. */
export type ServiceRole = 'admin' | 'member'

export interface Organization {
  /** Organisation did:web from the SimpulseID token. */
  id: string
  name: string
  contactEmail: string | null
  website: string | null
}

/** GET /profile */
export interface Profile {
  user: { id: string; email: string; name: string | null; serviceRole: ServiceRole }
  organization: Organization
}

export const LISTING_STATUSES = ['uploaded', 'checking', 'validated', 'rejected', 'published', 'unpublished'] as const

export type ListingStatus = (typeof LISTING_STATUSES)[number]

export type Seller = Organization

/** GET /v1/listings item. Facts derived from the asset's JSON-LD. */
export interface PublicListing {
  id: string
  title: string | null
  description: string | null
  license: string | null
  assetSha256: string
  assetSizeBytes: number | null
  assetType: string | null
  format: string | null
  formatVersion: string | null
  seller: Seller
  status: 'published'
  publishedAt: string
  updatedAt: string
}

type JsonLdNode = Record<string, unknown>

/** Full listing metadata document (JSON-LD). */
export interface ListingMetadata extends JsonLdNode {
  asset?: {
    manifest?: JsonLdNode
    domainMetadata?: JsonLdNode
    readme?: string
  } | null
}

/** Manifest-`isPublic` file of a published listing. `url` is relative to the API root. */
export interface ListingArtifact {
  path: string
  mimeType: string
  url: string
}

/** GET /v1/listings/:id */
export interface PublicListingDetail extends PublicListing {
  metadata: ListingMetadata
  artifacts: ListingArtifact[]
}

/** Keyset-paginated GET /v1/listings */
export interface ListingPage {
  items: PublicListing[]
  nextCursor: string | null
}

export interface ValidationResult {
  error: string
  errors: string[]
}

/** GET /v1/listings/mine — own-org listing, all statuses. */
export interface MyListing {
  id: string
  title: string | null
  description: string | null
  license: string | null
  status: ListingStatus
  assetSha256: string
  assetSizeBytes: number | null
  validationResult: ValidationResult | null
  publishedAt: string | null
  unpublishedAt: string | null
  createdAt: string
  updatedAt: string
}

/** POST /v1/listings/:id/publish body */
export interface PublishInput {
  title: string
  description?: string
  license: string
}
