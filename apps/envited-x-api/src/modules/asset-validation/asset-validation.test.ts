import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { countAmountOfFilesInZip, extractFromByteArray, read } from './archive'
import { ERRORS } from './constants'
import { validateAssetZip } from './index'
import { validateShacl } from './shacl'

const FIXTURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const fixture = (name: string) => readFileSync(path.join(FIXTURES_DIR, name))

describe('modules/asset-validation (e2e on fixtures)', () => {
  describe('validateAssetZip', () => {
    it('should validate a real ENVITED asset zip', async () => {
      const result = await validateAssetZip(fixture('example_asset.zip'))

      expect(result.isValid).toBe(true)
      expect(result.error).toBeUndefined()
      expect(result.data?.readme).toContain('#')
      expect(result.data?.manifest['@type']).toBeDefined()
      expect(result.data?.domainMetadata['@context']).toBeDefined()
      expect(result.data?.manifestSha256).toMatch(/^[0-9a-f]{64}$/)
      expect(result.data?.domainMetadataSha256).toMatch(/^[0-9a-f]{64}$/)
    }, 30000)

    it('should reject a zip without README', async () => {
      const result = await validateAssetZip(fixture('invalidAsset.zip'))

      expect(result).toEqual({
        isValid: false,
        error: ERRORS.README_FILE_NOT_FOUND,
      })
    })

    it('should reject garbage input with a readable error', async () => {
      const result = await validateAssetZip(Buffer.from('not a zip'))

      expect(result.isValid).toBe(false)
      expect(typeof result.error).toBe('string')
    })
  })

  describe('archive', () => {
    it('should count only files, not directories', async () => {
      expect(await countAmountOfFilesInZip(new Uint8Array(fixture('example_asset.zip')))).toBe(9)
    })

    it('should extract and read an entry', async () => {
      const entry = await extractFromByteArray(new Uint8Array(fixture('example_asset.zip')), 'README.md')
      expect(entry?.filename).toBe('README.md')
      expect(await read(entry)).toContain('#')
    })

    it('should return undefined for a missing entry', async () => {
      expect(await extractFromByteArray(new Uint8Array(fixture('example_asset.zip')), 'nope.txt')).toBeUndefined()
    })

    it('should return undefined count for a broken archive', async () => {
      expect(await countAmountOfFilesInZip(new Uint8Array([1, 2, 3]))).toBeUndefined()
    })
  })

  describe('validateShacl', () => {
    const shape = fixture('shaclSchema.ttl').toString()

    it('should conform for valid data', async () => {
      const result = await validateShacl(shape)(fixture('shaclData.jsonld').toString())

      expect(result).toEqual({ conforms: true, results: [] })
    })

    it('should report violations for invalid data', async () => {
      const data = JSON.parse(fixture('shaclData.jsonld').toString())
      data.age = 12 // below sh:minInclusive 15

      const result = await validateShacl(shape)(JSON.stringify(data))

      expect(result.conforms).toBe(false)
      expect(result.results.length).toBeGreaterThan(0)
      expect(result.results[0].message).toBeTruthy()
      expect(result.results[0].path).toBe('http://schema.org/age')
    })
  })
})
