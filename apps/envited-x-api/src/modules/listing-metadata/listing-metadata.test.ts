import { buildListingMetadata } from './index'

describe('buildListingMetadata', () => {
  const input = {
    listingId: '4f9b6a1e-0000-4000-8000-000000000001',
    title: 'Test Asset',
    description: 'A scenario package',
    assetSha256: 'ab'.repeat(32),
    license: 'Default license: evaluation only, no redistribution.',
    sellerOrgId: 'did:web:acme.example',
    extractedMetadata: {
      manifest: { '@id': 'manifest' },
      domainMetadata: { '@type': 'hdmap:HdMap' },
      readme: '# Readme',
    },
  }

  it('builds the JSON-LD blob with asset sub-object', () => {
    expect(buildListingMetadata(input)).toEqual({
      '@context': { '@vocab': 'https://ontologies.envited-x.net/marketplace/v1/' },
      '@id': `urn:uuid:${input.listingId}`,
      '@type': 'AssetListing',
      'title': input.title,
      'description': input.description,
      'assetSha256': input.assetSha256,
      'license': input.license,
      'seller': { '@id': input.sellerOrgId },
      'asset': input.extractedMetadata,
    })
  })

  it('has no price/currency/terms', () => {
    const metadata = buildListingMetadata(input)
    expect(metadata).not.toHaveProperty('priceCents')
    expect(metadata).not.toHaveProperty('currency')
    expect(metadata).not.toHaveProperty('terms')
  })

  it('omits empty description and missing asset', () => {
    const metadata = buildListingMetadata({ ...input, description: null, extractedMetadata: null })
    expect(metadata).not.toHaveProperty('description')
    expect(metadata).not.toHaveProperty('asset')
  })
})
