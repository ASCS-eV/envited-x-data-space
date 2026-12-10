import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ERRORS } from './constants'
import { Manifest, ManifestLink } from './types'
import * as SUT from './utils'

const FIXTURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const manifest = JSON.parse(readFileSync(path.join(FIXTURES_DIR, 'manifest.json'), 'utf-8')) as Manifest

describe('modules/asset-validation/utils', () => {
  describe('getDomainMetadataPath', () => {
    it('should return domainMetadata path', () => {
      const result = SUT.getDomainMetadataPath(manifest)

      expect(result).toBe('metadata/hdmap_instance.json')
    })
  })

  describe('formatManifestLinkPath', () => {
    it('should format manifest link path', () => {
      const result = SUT.formatManifestLinkPath('./metadata/domainMetadata.json')

      expect(result).toEqual('metadata/domainMetadata.json')
    })
  })

  describe('getPathsFromManifestLinks', () => {
    it('should return an array with paths', () => {
      const manifestLinks = [
        {
          '@type': 'manifest:Link',
          'manifest:hasAccessRole': { '@type': 'manifest:AccessRole', '@id': 'envited-x:isOwner' },
          'manifest:hasCategory': {
            '@type': 'manifest:Category',
            '@id': 'envited-x:isSimulationData',
          },
          'manifest:hasFileMetadata': {
            '@type': 'manifest:FileMetadata',
            'manifest:filePath': {
              '@value': './simulation-data/TestfeldNiedersachsen_ALKS_ODR_sample_offset.xodr',
              '@type': 'xsd:anyURI',
            },
            'manifest:mimeType': {
              '@value': 'application/x-xodr',
              '@type': 'xsd:string',
            },
          },
        },
      ] as ManifestLink[]
      const result = SUT.getPathsFromManifestLinks(manifestLinks)

      expect(result).toEqual([
        {
          path: 'simulation-data/TestfeldNiedersachsen_ALKS_ODR_sample_offset.xodr',
          category: 'envited-x:isSimulationData',
          mimeType: 'application/x-xodr',
        },
      ])
    })

    it('should skip remote urls', () => {
      const manifestLinks = [
        {
          '@type': 'manifest:Link',
          'manifest:hasAccessRole': { '@type': 'manifest:AccessRole', '@id': 'envited-x:isPublic' },
          'manifest:hasCategory': { '@type': 'manifest:Category', '@id': 'envited-x:isLicense' },
          'manifest:hasFileMetadata': {
            '@type': 'manifest:FileMetadata',
            'manifest:filePath': { '@value': 'https://example.com/LICENSE', '@type': 'xsd:anyURI' },
            'manifest:mimeType': { '@value': 'text/plain', '@type': 'xsd:string' },
          },
        },
      ] as ManifestLink[]

      expect(SUT.getPathsFromManifestLinks(manifestLinks)).toEqual([])
    })
  })

  describe('getAllManifestLinksAndFormatPaths', () => {
    it('should return an array with all the declared files paths', () => {
      const result = SUT.getAllManifestLinksAndFormatPaths(manifest)

      expect(result).toEqual([
        'manifest_reference.json',
        'simulation-data/TestfeldNiedersachsen_ALKS_ODR_sample_offset.xodr',
        'simulation-data/TestfeldNiedersachsen_ALKS_ODR_sample_offset.bjson',
        'documentation/TestfeldNiedersachsen_ALKS_ODR_sample_offset_Documentation.pdf',
        'documentation/TestfeldNiedersachsen_ALKS_ODR_sample_offset_Documentation_stats.txt',
        'metadata/hdmap_instance.json',
        'validation-reports/TestfeldNiedersachsen_ALKS_ODR_sample_offset_asam_cb_xodr.xqar',
        'validation-reports/TestfeldNiedersachsen_ALKS_ODR_sample_offset_asam_cb_xodr_QCReport.txt',
        'validation-reports/TestfeldNiedersachsen_ALKS_ODR_sample_offset_openmsl_cb_xodr.xqar',
        'README.md',
        'media/TestfeldNiedersachsen_ALKS_ODR_sample_offset_impression-01.png',
        'media/TestfeldNiedersachsen_ALKS_ODR_sample_offset_impression-02.png',
        'media/TestfeldNiedersachsen_ALKS_ODR_sample_offset_impression-03.png',
        'media/bbox.geojson',
        'media/roadNetwork.geojson',
        'media/3d_preview/breakLines.json',
        'media/3d_preview/junctions.json',
        'media/3d_preview/laneSections.json',
        'media/3d_preview/lanes.json',
        'media/3d_preview/objects.json',
        'media/3d_preview/refLine.json',
        'media/3d_preview/roadMarks.json',
        'media/3d_preview/roads.json',
        'media/3d_preview/signals.json',
        'validation-reports/TestfeldNiedersachsen_ALKS_ODR_sample_offset_openmsl_cb_xodr_QCReport.txt',
      ])
    })
  })

  describe('getPublicArtifacts', () => {
    it('should return only local artifacts whose accessRole is isPublic', () => {
      const result = SUT.getPublicArtifacts(manifest)

      expect(result.map(({ path }) => path)).toEqual([
        'manifest_reference.json',
        'documentation/TestfeldNiedersachsen_ALKS_ODR_sample_offset_Documentation.pdf',
        'metadata/hdmap_instance.json',
        'validation-reports/TestfeldNiedersachsen_ALKS_ODR_sample_offset_asam_cb_xodr_QCReport.txt',
        'README.md',
        'media/TestfeldNiedersachsen_ALKS_ODR_sample_offset_impression-01.png',
      ])
      expect(result.find(({ path }) => path.endsWith('.png'))).toEqual({
        path: 'media/TestfeldNiedersachsen_ALKS_ODR_sample_offset_impression-01.png',
        mimeType: 'image/png',
        category: 'envited-x:isMedia',
      })
      // remote license link (https://…) must be excluded
      expect(result.some(({ path }) => path.startsWith('https://'))).toBe(false)
    })
  })

  describe('getDomainMetadataSchemas', () => {
    it('should pick known shapes and ignore non-validatable prefixes', () => {
      const context = {
        'hdmap': 'https://example.com/hdmap/',
        'general': 'https://example.com/general/',
        'xsd': 'http://www.w3.org/2001/XMLSchema#',
        'unknown-prefix': 'https://example.com/unknown/',
      }

      const result = SUT.getDomainMetadataSchemas(context)

      expect(result).toHaveLength(2)
      result.forEach(schema => expect(typeof schema).toBe('string'))
    })
  })

  describe('sha256Hex', () => {
    it('should compute sha256 hex digest', () => {
      expect(SUT.sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    })
  })

  describe('formatFilesErrorMessage', () => {
    it('should format error messages correctly', () => {
      const errors = [{ error: 'file1.json' }, { error: 'file2.txt' }]

      const result = SUT.formatFilesErrorMessage(errors)

      expect(result).toEqual(`${ERRORS.FILES_NOT_FOUND} - file1.json, file2.txt`)
    })
  })
})
