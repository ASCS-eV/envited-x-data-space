import { artifactUrl, deriveAssetFacts, isSafeArtifactPath } from './views'

describe('listing views', () => {
  it('derives asset facts prefix-agnostically', () => {
    expect(
      deriveAssetFacts({
        asset: {
          domainMetadata: {
            '@type': 'hdmap:HdMap',
            'hdmap:hasDataResourceExtension': {
              'hdmap:hasFormat': {
                'hdmap:formatType': { '@value': 'ASAM OpenDRIVE' },
                'hdmap:version': '1.6',
              },
            },
          },
        },
      }),
    ).toEqual({ assetType: 'HdMap', format: 'ASAM OpenDRIVE', formatVersion: '1.6' })
    expect(deriveAssetFacts({})).toEqual({ assetType: null, format: null, formatVersion: null })
  })

  it('URL-encodes artifact path segments', () => {
    expect(artifactUrl('abc', 'media/my image #1.png')).toBe('/v1/listings/abc/artifacts/media/my%20image%20%231.png')
  })

  it('rejects traversal / absolute artifact paths', () => {
    expect(isSafeArtifactPath('media/preview.png')).toBe(true)
    expect(isSafeArtifactPath('../other/public/x.png')).toBe(false)
    expect(isSafeArtifactPath('media/../../x')).toBe(false)
    expect(isSafeArtifactPath('/etc/passwd')).toBe(false)
    expect(isSafeArtifactPath('a\\b')).toBe(false)
    expect(isSafeArtifactPath('a//b')).toBe(false)
    expect(isSafeArtifactPath('')).toBe(false)
  })
})
