/**
 * Asset zip quality pipeline (revived legacy SHACL validation, node-only):
 * README presence, manifest extraction + SHACL conformance, resource
 * existence, file-count match, domain-metadata SHACL conformance.
 */
import { countAmountOfFilesInZip, extractFromByteArray, read, readBinary } from './archive'
import { extractDomainMetadata, extractManifest, extractReadme } from './resources'
import { checkIfAllResourcesInManifestExist, validateAsset } from './validation'

export type { AssetValidationData, AssetValidationResult, Manifest } from './types'
export type { PublicArtifact } from './utils'
export { getPublicArtifacts } from './utils'

/** Raw bytes of one archive file (path without leading './'). */
export const readArtifactFromZip = async (zip: Buffer | Uint8Array, path: string): Promise<Uint8Array> =>
  readBinary(await extractFromByteArray(new Uint8Array(zip), path))

const validate = validateAsset({
  extractManifest,
  extractDomainMetadata,
  extractReadme,
  checkIfAllResourcesInManifestExist: checkIfAllResourcesInManifestExist({ extract: extractFromByteArray, read }),
  countAmountOfFilesInZip,
})

export const validateAssetZip = (zip: Buffer | Uint8Array) => validate(new Uint8Array(zip))
