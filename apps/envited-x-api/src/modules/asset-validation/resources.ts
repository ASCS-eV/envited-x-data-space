import { extractFromByteArray, read } from './archive'
import { MANIFEST_FILE, README_FILE } from './constants'
import { SCHEMA } from './schemas'
import { validateShacl } from './shacl'
import { Manifest, ShaclResult } from './types'
import { getDomainMetadataPath, getDomainMetadataSchemas, sha256Hex } from './utils'

const readFileFromZip = async (assetArchive: Uint8Array, path: string): Promise<string> => {
  const entry = await extractFromByteArray(assetArchive, path)
  if (!entry) throw new Error(`${path} not found in asset archive`)
  return read(entry)
}

export const extractManifest = async (assetArchive: Uint8Array) => {
  const raw = await readFileFromZip(assetArchive, MANIFEST_FILE)
  const manifest = JSON.parse(raw) as Manifest
  const { conforms, results } = await validateShacl(SCHEMA.manifest)(raw)

  return { conforms, report: results, data: manifest, sha256: sha256Hex(raw) }
}

export const extractDomainMetadata = async (assetArchive: Uint8Array, manifest: Manifest) => {
  const domainMetadataPath = getDomainMetadataPath(manifest)
  const raw = await readFileFromZip(assetArchive, domainMetadataPath)
  const domainMetadata = JSON.parse(raw) as Record<string, unknown>
  const schemas = getDomainMetadataSchemas((domainMetadata['@context'] ?? {}) as Record<string, unknown>)
  const validations = await Promise.all(schemas.map(schema => validateShacl(schema)(raw)))

  return {
    conforms: validations.every(v => v.conforms),
    report: validations.flatMap(v => v.results) as ShaclResult[],
    data: domainMetadata,
    sha256: sha256Hex(raw),
  }
}

export const extractReadme = async (assetArchive: Uint8Array) => {
  try {
    return await readFileFromZip(assetArchive, README_FILE)
  } catch {
    return null
  }
}
