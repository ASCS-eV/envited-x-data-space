import { Entry } from '@zip.js/zip.js'
import { equals, has, isEmpty, isNil } from 'ramda'

import { ERRORS } from './constants'
import { AssetValidationResult, Manifest, ShaclResult } from './types'
import { formatFilesErrorMessage, getAllManifestLinksAndFormatPaths } from './utils'

const toMessages = (results: ShaclResult[] = []) =>
  results.map(({ message, path, focusNode }) => [message, path, focusNode].filter(Boolean).join(' | '))

export const validateAsset =
  ({
    extractManifest,
    extractDomainMetadata,
    checkIfAllResourcesInManifestExist,
    countAmountOfFilesInZip,
    extractReadme,
  }: {
    extractManifest: (
      assetArchive: Uint8Array,
    ) => Promise<{ conforms: boolean; data: Manifest; report?: ShaclResult[]; sha256?: string }>
    extractDomainMetadata: (
      assetArchive: Uint8Array,
      manifest: Manifest,
    ) => Promise<{ conforms: boolean; data: Record<string, unknown>; report?: ShaclResult[]; sha256?: string }>
    extractReadme: (assetArchive: Uint8Array) => Promise<string | null>
    checkIfAllResourcesInManifestExist: (
      assetArchive: Uint8Array,
      manifest: Manifest,
    ) => Promise<{ errors: { error: string }[]; amount: number }>
    countAmountOfFilesInZip: (assetArchive: Uint8Array) => Promise<number | undefined>
  }) =>
  async (uploadedAsset: Uint8Array): Promise<AssetValidationResult> => {
    try {
      const readme = await extractReadme(uploadedAsset)
      if (isNil(readme)) {
        return {
          isValid: false,
          error: ERRORS.README_FILE_NOT_FOUND,
        }
      }

      const {
        conforms: manifestConforms,
        data: manifest,
        report: manifestReport,
        sha256: manifestSha256,
      } = await extractManifest(uploadedAsset)
      const manifestFiles = await checkIfAllResourcesInManifestExist(uploadedAsset, manifest)

      if (!isEmpty(manifestFiles.errors)) {
        return {
          isValid: false,
          error: formatFilesErrorMessage(manifestFiles.errors),
        }
      }

      const amountOfFilesInZip = await countAmountOfFilesInZip(uploadedAsset)

      if (!equals(amountOfFilesInZip)(manifestFiles.amount)) {
        return {
          isValid: false,
          error: `${amountOfFilesInZip} files found, should be ${manifestFiles.amount} files`,
        }
      }

      const {
        conforms: domainMetadataConforms,
        data: domainMetadata,
        report: domainMetadataReport,
        sha256: domainMetadataSha256,
      } = await extractDomainMetadata(uploadedAsset, manifest)

      if (!manifestConforms) {
        return { isValid: false, error: ERRORS.MANIFEST_INVALID, errors: toMessages(manifestReport) }
      }

      if (!domainMetadataConforms) {
        return { isValid: false, error: ERRORS.DOMAIN_METADATA_INVALID, errors: toMessages(domainMetadataReport) }
      }

      return {
        isValid: true,
        data: {
          manifest,
          domainMetadata,
          readme,
          manifestSha256: manifestSha256 ?? '',
          domainMetadataSha256: domainMetadataSha256 ?? '',
        },
      }
    } catch (error) {
      return { isValid: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

export const checkIfAllResourcesInManifestExist =
  ({
    extract,
    read,
  }: {
    extract: (archive: Uint8Array, fileName: string) => Promise<Entry | undefined>
    read: (entry: Entry | undefined) => Promise<string>
  }) =>
  async (archive: Uint8Array, manifest: Manifest) => {
    const links = getAllManifestLinksAndFormatPaths(manifest)
    const wrappedPromises = links.map((fileName: string) =>
      extract(archive, fileName)
        ?.then(read)
        .catch(() => ({ error: fileName })),
    )

    const errors = await Promise.all(wrappedPromises).then(
      results => results.filter(result => has('error')(result) && result?.error) as { error: string }[],
    )

    return {
      errors,
      amount: links.length,
    }
  }
