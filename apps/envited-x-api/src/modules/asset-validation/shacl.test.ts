import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { fileEntry, readText, withArchive } from './archive'
import { validateDomainMetadataJson, validateManifestJson } from './resources'
import { DOMAIN_ROOT_CLASS, SCHEMA } from './schemas'
import { validateShacl } from './shacl'

const FIXTURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')

/** manifest_reference.json and metadata/scenario_instance.json of the real example asset. */
const fromExampleAsset = async (entry: string) => {
  const zip = new Uint8Array(readFileSync(path.join(FIXTURES_DIR, 'example_asset.zip')))
  const text = await withArchive(zip, async archive => readText(fileEntry(archive, entry)))
  return JSON.parse(text) as Record<string, any>
}
const manifest = () => fromExampleAsset('manifest_reference.json')
const metadata = () => fromExampleAsset('metadata/scenario_instance.json')
const conforms = async (validate: (raw: string) => Promise<{ conforms: boolean }>, doc: unknown) =>
  (await validate(JSON.stringify(doc))).conforms

describe('asset metadata validation refuses vacuous passes', () => {
  it('accepts the example asset', async () => {
    expect(await conforms(validateManifestJson, await manifest())).toBe(true)
    expect(await conforms(validateDomainMetadataJson, await metadata())).toBe(true)
  })

  it('rejects metadata whose prefixes point at a foreign namespace', async () => {
    const doc = await metadata()
    doc['@context'].scenario = 'https://evil.example/scenario#'
    expect(await conforms(validateDomainMetadataJson, doc)).toBe(false)
  })

  it('rejects metadata with no domain vocabulary', async () => {
    const doc = { '@context': { ex: 'https://example.com/' }, '@id': 'ex:x', '@type': 'ex:Anything' }
    expect(await conforms(validateDomainMetadataJson, doc)).toBe(false)
  })

  it('rejects metadata typed only by a generic vocabulary', async () => {
    const doc = await metadata()
    doc['@type'] = 'envited-x:Content'
    expect(await conforms(validateDomainMetadataJson, doc)).toBe(false)
  })

  it.each([
    'scenario:Quantity',
    'scenario:Quality',
    'scenario:Format',
    'scenario:Content',
    'scenario:DataSource',
    'georeference:LatLonCoordinate',
  ])('rejects metadata whose root is the leaf class %s', async type => {
    const { '@context': context } = await metadata()
    const doc = { '@context': context, '@id': 'urn:x', '@type': type }
    if (type === 'georeference:LatLonCoordinate') Object.assign(doc, { 'georeference:lat': 1, 'georeference:lon': 2 })
    const result = await validateDomainMetadataJson(JSON.stringify(doc))
    expect(result.conforms).toBe(false)
    expect(JSON.stringify(result.results)).toContain('Root node must be')
  })

  it('rejects an empty domain root', async () => {
    const { '@context': context } = await metadata()
    expect(
      await conforms(validateDomainMetadataJson, { '@context': context, '@id': 'urn:x', '@type': 'scenario:Scenario' }),
    ).toBe(false)
  })

  it('names a root class every domain vocabulary actually targets', () => {
    for (const [key, name] of Object.entries(DOMAIN_ROOT_CLASS)) {
      expect(SCHEMA[key]).toMatch(new RegExp(`sh:targetClass ${key}:${name}\\b`))
    }
  })

  it('rejects a manifest whose root is not a Manifest', async () => {
    const doc = await manifest()
    doc['@type'] = 'manifest:Link'
    expect(await conforms(validateManifestJson, doc)).toBe(false)
  })

  it('rejects a manifest with a spoofed namespace', async () => {
    const doc = await manifest()
    doc['@context'].scenario = 'https://evil.example/scenario#'
    expect(await conforms(validateManifestJson, doc)).toBe(false)
  })
})

describe('remote @context', () => {
  it('is refused, never fetched', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch')
    const doc = { '@context': 'http://169.254.169.254/latest/meta-data/', '@id': 'x', 'name': 'y' }
    await expect(validateShacl('')(JSON.stringify(doc))).rejects.toThrow(/169\.254\.169\.254/)
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})
