import rdf from '@zazuko/env-node'
import { Readable } from 'node:stream'
import SHACLValidator from 'rdf-validate-shacl'

import { ShaclValidation } from './types'

const parseDataset = async (mediaType: string, content: string) => {
  const quadStream = rdf.formats.parsers.import(mediaType, Readable.from([content]))
  if (!quadStream) throw new Error(`No RDF parser registered for ${mediaType}`)
  return rdf.dataset().import(quadStream)
}

export const parseJsonLd = (content: string) => parseDataset('application/ld+json', content)

export const parseTurtle = (content: string) => parseDataset('text/turtle', content)

export const validateShacl =
  (shapeTtl: string) =>
  async (dataJsonLd: string): Promise<ShaclValidation> => {
    const [shapes, data] = await Promise.all([parseTurtle(shapeTtl), parseJsonLd(dataJsonLd)])
    const validator = new SHACLValidator(shapes, { factory: rdf })
    const report = await validator.validate(data)

    return {
      conforms: report.conforms,
      results: report.results.map(result => ({
        message: result.message.map(m => m.value).join('; '),
        path: result.path?.value,
        focusNode: result.focusNode?.value,
        severity: result.severity?.value,
      })),
    }
  }
