import { ERRORS } from './constants'
import { Manifest } from './types'
import * as SUT from './validation'

describe('modules/asset-validation/validation', () => {
  describe('checkIfAllResourcesInManifestExist', () => {
    it('should return empty errors when all resources exist', async () => {
      const extractStub = jest.fn().mockResolvedValue('file-content')
      const readStub = jest.fn().mockResolvedValue('file-content')

      const result = await SUT.checkIfAllResourcesInManifestExist({
        extract: extractStub,
        read: readStub,
      })(new Uint8Array([1, 2, 3]), {} as Manifest)

      expect(result).toEqual({
        errors: [],
        amount: 3,
      })
      expect(extractStub).toHaveBeenCalledTimes(3)
      expect(readStub).toHaveBeenCalledTimes(3)
    })

    it('should report errors for missing resources', async () => {
      const manifest = {
        '@context': {},
        '@id': 'id',
        '@type': 'type',
        'manifest:hasManifestReference': {
          '@type': 'refType',
          'manifest:hasAccessRole': { '@type': 'roleType', '@id': 'envited-x:isOwner' },
          'manifest:hasCategory': { '@type': 'catType', '@id': 'envited-x:isDocumentation' },
          'manifest:hasFileMetadata': {
            '@type': 'metaType',
            'manifest:filePath': { '@value': 'file1.json', '@type': 'string' },
            'manifest:mimeType': { '@value': 'application/json', '@type': 'string' },
          },
        },
        'manifest:hasLicense': {
          '@type': 'licenseType',
          'gx:license': { '@value': 'MIT' },
          'manifest:licenseData': {
            '@type': 'licenseDataType',
            'manifest:hasAccessRole': { '@type': 'roleType', '@id': 'envited-x:isOwner' },
            'manifest:hasCategory': { '@type': 'catType', '@id': 'envited-x:isLicense' },
            'manifest:hasFileMetadata': {
              '@type': 'metaType',
              'manifest:filePath': { '@value': 'missing-file.txt', '@type': 'string' },
              'manifest:mimeType': { '@value': 'text/plain', '@type': 'string' },
            },
          },
        },
        'manifest:hasArtifacts': [
          {
            '@type': 'artifactType',
            'manifest:hasAccessRole': { '@type': 'roleType', '@id': 'envited-x:isOwner' },
            'manifest:hasCategory': { '@type': 'catType', '@id': 'envited-x:isDocumentation' },
            'manifest:hasFileMetadata': {
              '@type': 'metaType',
              'manifest:filePath': { '@value': 'file1.json', '@type': 'string' },
              'manifest:mimeType': { '@value': 'application/json', '@type': 'string' },
            },
          },
          {
            '@type': 'artifactType',
            'manifest:hasAccessRole': { '@type': 'roleType', '@id': 'envited-x:isOwner' },
            'manifest:hasCategory': { '@type': 'catType', '@id': 'envited-x:isDocumentation' },
            'manifest:hasFileMetadata': {
              '@type': 'metaType',
              'manifest:filePath': { '@value': 'missing-file.txt', '@type': 'string' },
              'manifest:mimeType': { '@value': 'text/plain', '@type': 'string' },
            },
          },
        ],
        'manifest:hasReferencedArtifacts': [],
      }

      const extractStub = jest.fn()
      extractStub.mockResolvedValueOnce('file1-content')
      extractStub.mockRejectedValueOnce(new Error('Not found'))
      const readStub = jest.fn().mockResolvedValue('file1-content')

      const result = await SUT.checkIfAllResourcesInManifestExist({
        extract: extractStub,
        read: readStub,
      })(new Uint8Array([1, 2]), manifest as unknown as Manifest)

      expect(result).toEqual({
        errors: [{ error: 'missing-file.txt' }],
        amount: 4,
      })
      expect(extractStub).toHaveBeenCalledTimes(4)
      expect(readStub).toHaveBeenCalledTimes(1)
    })
  })

  describe('validateAsset', () => {
    let extractManifestStub: jest.Mock
    let extractDomainMetadataStub: jest.Mock
    let checkIfAllResourcesInManifestExistStub: jest.Mock
    let countAmountOfFilesInZipStub: jest.Mock
    let extractReadmeStub: jest.Mock

    beforeEach(() => {
      extractManifestStub = jest.fn()
      extractDomainMetadataStub = jest.fn()
      checkIfAllResourcesInManifestExistStub = jest.fn()
      countAmountOfFilesInZipStub = jest.fn()
      extractReadmeStub = jest.fn()
    })

    const buildValidateAsset = () =>
      SUT.validateAsset({
        extractManifest: extractManifestStub,
        extractDomainMetadata: extractDomainMetadataStub,
        checkIfAllResourcesInManifestExist: checkIfAllResourcesInManifestExistStub,
        countAmountOfFilesInZip: countAmountOfFilesInZipStub,
        extractReadme: extractReadmeStub,
      })

    it('should validate a complete and valid asset', async () => {
      extractReadmeStub.mockResolvedValue('# Readme content')
      extractManifestStub.mockResolvedValue({
        conforms: true,
        data: { id: 'test-manifest' },
        sha256: 'MANIFEST_SHA',
      })
      checkIfAllResourcesInManifestExistStub.mockResolvedValue({
        errors: [],
        amount: 5,
      })
      countAmountOfFilesInZipStub.mockResolvedValue(5)
      extractDomainMetadataStub.mockResolvedValue({
        conforms: true,
        data: { name: 'Test Asset' },
        sha256: 'DOMAIN_METADATA_SHA',
      })

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result).toEqual({
        isValid: true,
        data: {
          manifest: { id: 'test-manifest' },
          domainMetadata: { name: 'Test Asset' },
          readme: '# Readme content',
          manifestSha256: 'MANIFEST_SHA',
          domainMetadataSha256: 'DOMAIN_METADATA_SHA',
        },
      })
    })

    it('should fail validation when README is missing', async () => {
      extractReadmeStub.mockResolvedValue(null)

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result).toEqual({
        isValid: false,
        error: ERRORS.README_FILE_NOT_FOUND,
      })
    })

    it('should fail validation when manifest files are missing', async () => {
      extractReadmeStub.mockResolvedValue('# Readme content')
      extractManifestStub.mockResolvedValue({
        conforms: true,
        data: { id: 'test-manifest' },
      })
      checkIfAllResourcesInManifestExistStub.mockResolvedValue({
        errors: [{ error: 'missing.txt' }],
        amount: 5,
      })

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result.isValid).toBe(false)
      expect(result.error).toContain(ERRORS.FILES_NOT_FOUND)
    })

    it('should fail validation when file count mismatch', async () => {
      extractReadmeStub.mockResolvedValue('# Readme content')
      extractManifestStub.mockResolvedValue({
        conforms: true,
        data: { id: 'test-manifest' },
      })
      checkIfAllResourcesInManifestExistStub.mockResolvedValue({
        errors: [],
        amount: 5,
      })
      countAmountOfFilesInZipStub.mockResolvedValue(6) // one extra file

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result.isValid).toBe(false)
      expect(result.error).toContain('6 files found, should be 5 files')
    })

    it('should fail with SHACL messages when manifest does not conform', async () => {
      extractReadmeStub.mockResolvedValue('# Readme content')
      extractManifestStub.mockResolvedValue({
        conforms: false,
        data: { id: 'test-manifest' },
        report: [{ message: 'Missing property', path: 'manifest:hasLicense' }],
      })
      checkIfAllResourcesInManifestExistStub.mockResolvedValue({ errors: [], amount: 5 })
      countAmountOfFilesInZipStub.mockResolvedValue(5)
      extractDomainMetadataStub.mockResolvedValue({ conforms: true, data: {} })

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result).toEqual({
        isValid: false,
        error: ERRORS.MANIFEST_INVALID,
        errors: ['Missing property | manifest:hasLicense'],
      })
    })

    it('should fail when domain metadata does not conform', async () => {
      extractReadmeStub.mockResolvedValue('# Readme content')
      extractManifestStub.mockResolvedValue({ conforms: true, data: { id: 'test-manifest' } })
      checkIfAllResourcesInManifestExistStub.mockResolvedValue({ errors: [], amount: 5 })
      countAmountOfFilesInZipStub.mockResolvedValue(5)
      extractDomainMetadataStub.mockResolvedValue({
        conforms: false,
        data: {},
        report: [{ message: 'Bad value' }],
      })

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result).toEqual({
        isValid: false,
        error: ERRORS.DOMAIN_METADATA_INVALID,
        errors: ['Bad value'],
      })
    })

    it('should handle errors during validation', async () => {
      extractReadmeStub.mockRejectedValue(new Error('Test error'))

      const result = await buildValidateAsset()(new Uint8Array([1, 2, 3]))

      expect(result).toEqual({
        isValid: false,
        error: 'Test error',
      })
    })
  })
})
