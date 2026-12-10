export const MANIFEST_FILE = 'manifest_reference.json'

export const README_FILE = 'README.md'

export const MANIFEST_ARTIFACTS = ['manifest:hasArtifacts']

export const MANIFEST_LICENSE_DATA = ['manifest:hasLicense', 'manifest:licenseData']

export const MANIFEST_REFERENCE = ['manifest:hasManifestReference']

export const MANIFEST_CATEGORY_ID = ['manifest:hasCategory', '@id']

export const MANIFEST_LINK_FILE_PATH = ['manifest:hasFileMetadata', 'manifest:filePath', '@value']

export const MANIFEST_LINK_MIME_TYPE = ['manifest:hasFileMetadata', 'manifest:mimeType', '@value']

export const MANIFEST_LINK_ACCESS_ROLE = ['manifest:hasAccessRole', '@id']

export const ERRORS = {
  DOMAIN_METADATA_INVALID: 'domainMetadata.json validation failed',
  MANIFEST_INVALID: 'manifest.json validation failed',
  FILES_NOT_FOUND: 'File(s) not found',
  README_FILE_NOT_FOUND: 'README.md file not found',
}
