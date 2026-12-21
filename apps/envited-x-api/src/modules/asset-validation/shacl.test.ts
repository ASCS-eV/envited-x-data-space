import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { extractFromByteArray, read } from './archive'
import { validateDomainMetadataJson, validateManifestJson } from './resources'
import { validateShacl } from './shacl'

const FIXTURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')

/** manifest_reference.json and metadata/scenario_instance.json of the real example asset. */
const fromExampleAsset = async (entry: string) => {
  const zip = new Uint8Array(readFileSync(path.join(FIXTURES_DIR, 'example_asset.zip')))
  const file = await extractFromByteArray(zip, entry)
  if (!file) throw new Error(`${entry} missing from example_asset.zip`)
  return JSON.parse(await read(file)) as Record<string, any>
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
