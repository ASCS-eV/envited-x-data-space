import { BlobWriter, TextReader, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ZIP_LIMITS, fileEntry, openArchive, readText, withArchive } from './archive'
import { ERRORS } from './constants'
import { streamArtifact, validateAssetZip } from './index'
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
    const example = () => new Uint8Array(fixture('example_asset.zip'))

    it('should count only files, not directories', async () => {
      expect(await withArchive(example(), async archive => archive.fileCount)).toBe(9)
    })

    it('should look up and read an entry', async () => {
      const text = await withArchive(example(), async archive => readText(fileEntry(archive, 'README.md')))
      expect(text).toContain('#')
    })

    it('should return undefined for a missing entry', async () => {
      expect(await withArchive(example(), async archive => fileEntry(archive, 'nope.txt'))).toBeUndefined()
    })

    it('should reject a broken archive', async () => {
      await expect(openArchive(new Uint8Array([1, 2, 3]))).rejects.toThrow()
    })

    it('should validate from a Blob without copying it', async () => {
      const result = await validateAssetZip(new Blob([example()]))
      expect(result.isValid).toBe(true)
    }, 30000)
  })

  describe('zip limits', () => {
    const zipOf = async (files: Record<string, string | Uint8Array>) => {
      const writer = new ZipWriter(new BlobWriter('application/zip'))
      for (const [name, content] of Object.entries(files)) {
        await writer.add(name, typeof content === 'string' ? new TextReader(content) : new Uint8ArrayReader(content))
      }
      return writer.close()
    }

    it('should refuse an archive with too many entries', async () => {
      const original = ZIP_LIMITS.maxEntries
      ZIP_LIMITS.maxEntries = 3
      try {
        const zip = await zipOf({ a: 'a', b: 'b', c: 'c', d: 'd' })
        await expect(openArchive(zip)).rejects.toThrow(/4 entries, limit is 3/)
        expect(await validateAssetZip(zip)).toEqual({ isValid: false, error: expect.stringMatching(/limit is 3/) })
      } finally {
        ZIP_LIMITS.maxEntries = original
      }
    })

    /** A zip that is only a central directory of `records` empty entries, with a zip64 end record. */
    const directoryOnlyZip = (records: number) => {
      const record = Buffer.alloc(46 + 8)
      record.writeUInt32LE(0x02014b50, 0)
      record.writeUInt16LE(8, 28)
      const directory = Buffer.alloc(record.length * records)
      for (let i = 0; i < records; i++) {
        record.write(String(i).padStart(8, '0'), 46, 'latin1')
        record.copy(directory, i * record.length)
      }
      const z64 = Buffer.alloc(56)
      z64.writeUInt32LE(0x06064b50, 0)
      z64.writeBigUInt64LE(44n, 4)
      z64.writeBigUInt64LE(BigInt(records), 24)
      z64.writeBigUInt64LE(BigInt(records), 32)
      z64.writeBigUInt64LE(BigInt(directory.length), 40)
      z64.writeBigUInt64LE(0n, 48)
      const locator = Buffer.alloc(20)
      locator.writeUInt32LE(0x07064b50, 0)
      locator.writeBigUInt64LE(BigInt(directory.length), 8)
      locator.writeUInt32LE(1, 16)
      const eocd = Buffer.alloc(22)
      eocd.writeUInt32LE(0x06054b50, 0)
      eocd.writeUInt16LE(0xffff, 8)
      eocd.writeUInt16LE(0xffff, 10)
      eocd.writeUInt32LE(0xffffffff, 12)
      eocd.writeUInt32LE(0xffffffff, 16)
      return new Uint8Array(Buffer.concat([directory, z64, locator, eocd]))
    }

    it('should refuse a huge central directory before parsing it', async () => {
      const zip = directoryOnlyZip(150_000) // ~8 MiB; previously OOMed a 400 MiB heap
      const heap = process.memoryUsage().heapUsed
      await expect(openArchive(zip)).rejects.toThrow(/150000 entries, limit is 10000/)
      expect(process.memoryUsage().heapUsed - heap).toBeLessThan(64 * 1024 * 1024)
    })

    it('should refuse a central directory over the byte cap', async () => {
      const original = ZIP_LIMITS.maxCentralDirectoryBytes
      ZIP_LIMITS.maxCentralDirectoryBytes = 100
      try {
        await expect(openArchive(directoryOnlyZip(5))).rejects.toThrow(/directory is 270 bytes, limit is 100/)
      } finally {
        ZIP_LIMITS.maxCentralDirectoryBytes = original
      }
    })

    it('should still open a zip64 directory within the limits', async () => {
      await expect(withArchive(directoryOnlyZip(5), async archive => archive.entries.size)).resolves.toBe(5)
    })

    it('should refuse a directory that is not where the end record says', async () => {
      const valid = new Uint8Array(await (await zipOf({ 'README.md': '# hi' })).arrayBuffer())
      const shifted = new Uint8Array([...new Uint8Array(64), ...valid])
      await expect(openArchive(shifted)).rejects.toThrow(/not where declared/)
    })

    it('should stop inflating a highly compressed metadata file at the text cap', async () => {
      const bomb = await zipOf({ 'README.md': new Uint8Array(ZIP_LIMITS.maxTextBytes + 1) })
      expect(bomb.size).toBeLessThan(1024 * 1024)
      const result = await validateAssetZip(bomb)
      expect(result).toEqual({ isValid: false, error: expect.stringMatching(/README\.md exceeds/) })
    })

    it('should enforce the cap on bytes actually inflated, not on the declared size', async () => {
      const zip = await zipOf({ 'big.bin': new Uint8Array(4096) })
      await withArchive(zip, async archive => {
        const entry = fileEntry(archive, 'big.bin') as NonNullable<ReturnType<typeof fileEntry>>
        entry.uncompressedSize = 10 // a lying header
        await expect(readText(entry, 1000)).rejects.toThrow(/exceeds 1000 bytes/)
      })
    })

    it('should fail, not hang, when an artifact is over its cap', async () => {
      const original = ZIP_LIMITS.maxArtifactBytes
      ZIP_LIMITS.maxArtifactBytes = 10
      try {
        const zip = await zipOf({ 'big.bin': new Uint8Array(100) })
        const upload = async (body: AsyncIterable<unknown>) => {
          for await (const _ of body) void _
        }
        await expect(withArchive(zip, archive => streamArtifact(archive, 'big.bin', upload))).rejects.toThrow(
          /exceeds 10 bytes/,
        )
      } finally {
        ZIP_LIMITS.maxArtifactBytes = original
      }
    })

    it('should stream a public artifact', async () => {
      const zip = await zipOf({ 'docs/a.txt': 'hello artifact' })
      const chunks: Buffer[] = []
      await withArchive(zip, archive =>
        streamArtifact(archive, 'docs/a.txt', async body => {
          for await (const chunk of body) chunks.push(Buffer.from(chunk))
        }),
      )
      expect(Buffer.concat(chunks).toString()).toBe('hello artifact')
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
