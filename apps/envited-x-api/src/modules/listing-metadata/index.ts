/**
 * Public listing metadata (JSON-LD), stored as listing.metadata_json at publish,
 * served on the detail route and written to Fuseki as graph urn:uuid:<id>.
 *
 * Deliberately absent: price (negotiated off-platform, mutable — a public price
 * list is also the cartel-law-adjacent surface to avoid). The license is the full
 * default license text: it applies unless a replacement is explicitly negotiated.
 */
const CONTEXT = { '@vocab': 'https://ontologies.envited-x.net/marketplace/v1/' }

export interface ListingMetadataInput {
  listingId: string
  title: string
  description?: string | null
  assetSha256: string
  license: string
  sellerOrgId: string
  /** validation output: { manifest, domainMetadata, readme, … } */
  extractedMetadata?: unknown
}

export const buildListingMetadata = (input: ListingMetadataInput): Record<string, unknown> => ({
  '@context': CONTEXT,
  '@id': `urn:uuid:${input.listingId}`,
  '@type': 'AssetListing',
  'title': input.title,
  ...(input.description ? { description: input.description } : {}),
  'assetSha256': input.assetSha256,
  'license': input.license,
  'seller': { '@id': input.sellerOrgId },
  ...(input.extractedMetadata !== undefined && input.extractedMetadata !== null
    ? { asset: input.extractedMetadata }
    : {}),
})
