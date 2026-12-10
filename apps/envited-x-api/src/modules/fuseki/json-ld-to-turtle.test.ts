import { jsonLdToTurtle } from './json-ld-to-turtle'

describe('jsonLdToTurtle', () => {
  it('converts listing metadata JSON-LD into non-empty turtle', async () => {
    const doc = {
      '@context': { '@vocab': 'https://ontologies.envited-x.net/marketplace/v1/' },
      '@id': 'urn:uuid:00000000-0000-4000-8000-000000000000',
      '@type': 'AssetListing',
      'title': 'HD map',
      'revision': 12345,
      'asset': { hdMap: { name: 'test' } },
    }

    const turtle = await jsonLdToTurtle(doc)

    // regression: n3 Writer silently emitted '' for non-DataFactory terms
    expect(turtle.length).toBeGreaterThan(0)
    expect(turtle).toContain('<urn:uuid:00000000-0000-4000-8000-000000000000>')
    expect(turtle).toContain('AssetListing')
    expect(turtle).toContain('"HD map"')
    expect(turtle).toContain('12345')
  })

  it('handles literals with quotes and newlines', async () => {
    const doc = {
      '@context': { '@vocab': 'https://ex.org/' },
      '@id': 'urn:uuid:00000000-0000-4000-8000-000000000001',
      'description': 'line one\nsays "hi"',
    }

    const turtle = await jsonLdToTurtle(doc)
    expect(turtle).toContain('line one')
    expect(turtle).toContain('hi')
  })

  it('refuses to fetch remote contexts', async () => {
    const doc = { '@context': 'http://169.254.169.254/ctx.jsonld', '@id': 'urn:uuid:x', 'title': 't' }
    await expect(jsonLdToTurtle(doc)).rejects.toBeDefined()
  })

  it('handles nested inline prefix contexts (asset manifest shape)', async () => {
    const doc = {
      '@context': { '@vocab': 'https://ontologies.envited-x.net/marketplace/v1/' },
      '@id': 'urn:uuid:00000000-0000-4000-8000-000000000002',
      'asset': {
        domainMetadata: {
          '@context': { hdmap: 'https://example.org/hdmap/' },
          '@type': 'hdmap:HdMap',
          'hdmap:name': 'Town',
        },
      },
    }
    const turtle = await jsonLdToTurtle(doc)
    expect(turtle).toContain('https://example.org/hdmap/HdMap')
    expect(turtle).toContain('"Town"')
  })

  it('rejects on invalid input', async () => {
    await expect(jsonLdToTurtle('not json-ld')).rejects.toBeDefined()
  })
})
