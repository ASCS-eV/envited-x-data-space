/**
 * Asset zip quality pipeline (revived legacy SHACL validation, node-only):
 * README presence, manifest extraction + SHACL conformance, resource
 * existence, file-count match, domain-metadata SHACL conformance.
 */
import { Readable } from 'node:stream'

import { Archive, ZIP_LIMITS, fileEntry, pipeEntry, withArchive } from './archive'
import { extractDomainMetadata, extractManifest, extractReadme } from './resources'
import type { AssetValidationResult } from './types'
import { checkIfAllResourcesInManifestExist, validateAsset } from './validation'

export type { AssetValidationData, AssetValidationResult, Manifest } from './types'
export type { PublicArtifact } from './utils'
export { getPublicArtifacts } from './utils'
export { withArchive } from './archive'
export type { Archive } from './archive'

const validate = validateAsset<Archive>({
  extractManifest,
  extractDomainMetadata,
  extractReadme,
  // existence only: a manifest-linked file is never inflated just to prove it is there
  checkIfAllResourcesInManifestExist: checkIfAllResourcesInManifestExist<Archive>({
    extract: async (archive, fileName) => fileEntry(archive, fileName),
    read: async entry => {
      if (!entry) throw new Error('missing')
    },
  }),
  countAmountOfFilesInZip: async archive => archive.fileCount,
})

/** Validates an archive that is already open. */
export const validateArchive = validate

/** Opens `zip` (a disk-backed Blob in production), validates it, closes it. */
export const validateAssetZip = (zip: Blob | Uint8Array): Promise<AssetValidationResult> =>
  withArchive(zip, validate).catch(error => ({
    isValid: false,
    error: error instanceof Error ? error.message : String(error),
  }))

/**
 * Streams one archive file (path without leading './') into `upload`, capped at
 * ZIP_LIMITS.maxArtifactBytes; nothing is buffered whole.
 */
export const streamArtifact = async (
  archive: Archive,
  path: string,
  upload: (body: Readable) => Promise<void>,
): Promise<void> => {
  const entry = fileEntry(archive, path)
  if (!entry) throw new Error(`${path} not found in asset archive`)
  const pipe = new TransformStream<Uint8Array, Uint8Array>()
  await Promise.all([
    pipeEntry(entry, pipe.writable, ZIP_LIMITS.maxArtifactBytes).catch(async (error: unknown) => {
      // a pre-check failure never touched the pipe: abort it so `upload` does not wait forever
      await pipe.writable.abort(error).catch(() => undefined)
      throw error
    }),
    upload(Readable.fromWeb(pipe.readable as import('node:stream/web').ReadableStream<Uint8Array>)),
  ])
}
