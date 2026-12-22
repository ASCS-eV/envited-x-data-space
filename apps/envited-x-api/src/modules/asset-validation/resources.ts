import { Archive, fileEntry, readText } from './archive'
import { MANIFEST_FILE, README_FILE } from './constants'
import { DOMAIN_ROOT_CLASS, SCHEMA } from './schemas'
import { validateDocument } from './shacl'
import { Manifest, ShaclResult } from './types'
import { getDomainMetadataPath, getDomainMetadataSchemaKeys, sha256Hex } from './utils'

const readFileFromZip = async (archive: Archive, path: string): Promise<string> => {
  const entry = fileEntry(archive, path)
  if (!entry) throw new Error(`${path} not found in asset archive`)
  return readText(entry)
}

const contextOf = (raw: string): Record<string, unknown> => {
  const context = (JSON.parse(raw) as Record<string, unknown>)['@context']
  return context && typeof context === 'object' && !Array.isArray(context) ? (context as Record<string, unknown>) : {}
}

/**
 * Manifest: manifest + envited-x shapes plus any domain shapes its @context names (scenario has its
 * own Manifest class). The root must be one of the Manifest classes those shapes target.
 */
export const validateManifestJson = (raw: string) => {
  const keys = [...new Set(['manifest', 'envited-x', ...getDomainMetadataSchemaKeys(contextOf(raw))])]
  return validateDocument(
    raw,
    keys.map(key => SCHEMA[key]),
    { isRootClass: iri => /[/#:]Manifest$/.test(iri) },
  )
}

const hasLocalName = (iri: string, name: string) => iri.endsWith(`/${name}`) || iri.endsWith(`#${name}`)

/**
 * Shapes come from the @context prefixes; the root must be typed with the root class of one of the
 * domain vocabularies named there (DOMAIN_ROOT_CLASS), e.g. scenario:Scenario, not scenario:Quantity.
 */
export const validateDomainMetadataJson = (raw: string) => {
  const keys = getDomainMetadataSchemaKeys(contextOf(raw))
  const rootKeys = keys.filter(key => key in DOMAIN_ROOT_CLASS)
  const rootNames = rootKeys.map(key => DOMAIN_ROOT_CLASS[key])
  return validateDocument(
    raw,
    keys.map(key => SCHEMA[key]),
    {
      rootShapeTtls: rootKeys.map(key => SCHEMA[key]),
      isRootClass: iri => rootNames.some(name => hasLocalName(iri, name)),
    },
  )
}

export const extractManifest = async (assetArchive: Archive) => {
  const raw = await readFileFromZip(assetArchive, MANIFEST_FILE)
  const manifest = JSON.parse(raw) as Manifest
  const { conforms, results } = await validateManifestJson(raw)

  return { conforms, report: results, data: manifest, sha256: sha256Hex(raw) }
}

export const extractDomainMetadata = async (assetArchive: Archive, manifest: Manifest) => {
  const domainMetadataPath = getDomainMetadataPath(manifest)
  const raw = await readFileFromZip(assetArchive, domainMetadataPath)
  const domainMetadata = JSON.parse(raw) as Record<string, unknown>
  const { conforms, results } = await validateDomainMetadataJson(raw)

  return {
    conforms,
    report: results as ShaclResult[],
    data: domainMetadata,
    sha256: sha256Hex(raw),
  }
}

/** null when absent; an over-limit or unreadable README throws (surfaced as the rejection reason). */
export const extractReadme = async (assetArchive: Archive) =>
  fileEntry(assetArchive, README_FILE) ? readFileFromZip(assetArchive, README_FILE) : null
