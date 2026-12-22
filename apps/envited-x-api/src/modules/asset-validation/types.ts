export enum ManifestCategoryId {
  envitedXIsDocumentation = 'envited-x:isDocumentation',
  envitedXIsLicense = 'envited-x:isLicense',
  envitedXIsManifest = 'envited-x:isManifest',
  envitedXIsMedia = 'envited-x:isMedia',
  envitedXIsMetadata = 'envited-x:isMetadata',
  envitedXIsMiscellaneous = 'envited-x:isMiscellaneous',
  envitedXIsSimulationData = 'envited-x:isSimulationData',
  envitedXIsReferencedSimulationData = 'envited-x:isReferencedSimulationData',
  envitedXIsValidationReport = 'envited-x:isValidationReport',
  envitedXIsOwner = 'envited-x:isOwner',
}

export enum AccessRole {
  envitedXIsOwner = 'envited-x:isOwner',
  manifestIsPublic = 'manifest:isPublic',
  envitedXIsPublic = 'envited-x:isPublic',
  envitedXIsRegistered = 'envited-x:isRegistered',
}

type ManifestArtifacts = [ManifestMetadataLink, ...ManifestLink[]]

export interface Manifest {
  '@context': Record<string, string>
  '@id': string
  '@type': string
  'manifest:hasManifestReference': ManifestLink
  'manifest:hasLicense': ManifestLicense
  'manifest:hasArtifacts': ManifestArtifacts
  'manifest:hasReferencedArtifacts': ManifestArtifacts
}

export interface ManifestValue<T> {
  '@value': T
  '@type': string
}

export interface ManifestHasFileMetadata {
  '@type': string
  'manifest:filePath': ManifestValue<string>
  'manifest:mimeType': ManifestValue<string>
  'manifest:fileSize'?: ManifestValue<number>
  'manifest:filename'?: ManifestValue<string>
}

export interface ManifestId<T> {
  '@type': string
  '@id': T
}

export interface ManifestLink {
  '@type': string
  'manifest:hasAccessRole': ManifestId<AccessRole>
  'manifest:hasCategory': ManifestId<ManifestCategoryId>
  'manifest:hasFileMetadata': ManifestHasFileMetadata
}

export interface ManifestMetadataLink extends ManifestLink {
  'manifest:iri': {
    '@id': string
  }
  'skos:note': ManifestValue<string>
  'sh:conformsTo': {
    '@id': string
  }
}

export interface ManifestLicense {
  '@type': string
  'gx:license': {
    '@value': string
  }
  'manifest:licenseData': ManifestLink
}

export interface ShaclResult {
  message: string
  path?: string
  focusNode?: string
  severity?: string
}

export interface ShaclValidation {
  conforms: boolean
  results: ShaclResult[]
}

export interface AssetValidationData {
  manifest: Manifest
  domainMetadata: Record<string, unknown>
  readme: string
  manifestSha256: string
  domainMetadataSha256: string
}

export interface AssetValidationResult {
  isValid: boolean
  error?: string
  /** Readable detail lines (e.g. SHACL violation messages). */
  errors?: string[]
  data?: AssetValidationData
}
