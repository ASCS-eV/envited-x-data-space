import rdf from '@zazuko/env-node'
import jsonld from 'jsonld'
import { Readable } from 'node:stream'
import SHACLValidator from 'rdf-validate-shacl'

import { noRemoteDocumentLoader } from '../../common/jsonld'
import { ShaclValidation } from './types'

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
const SH_TARGET_CLASS = 'http://www.w3.org/ns/shacl#targetClass'
const SH_VIOLATION = 'http://www.w3.org/ns/shacl#Violation'

type Dataset = Awaited<ReturnType<typeof parseTurtle>>

const parseDataset = async (mediaType: string, content: string) => {
  const quadStream = rdf.formats.parsers.import(mediaType, Readable.from([content]))
  if (!quadStream) throw new Error(`No RDF parser registered for ${mediaType}`)
  return rdf.dataset().import(quadStream)
}

export const parseTurtle = (content: string) => parseDataset('text/turtle', content)

/** JSON-LD → dataset through jsonld.js, so a remote @context is refused, not fetched. */
export const parseJsonLd = async (content: string) => {
  const nquads = (await jsonld.toRDF(JSON.parse(content) as jsonld.JsonLdDocument, {
    format: 'application/n-quads',
    documentLoader: noRemoteDocumentLoader,
  })) as string
  return parseDataset('application/n-quads', nquads)
}

/** Expanded @type IRIs of the document's single top-level node; [] if there is not exactly one. */
export const rootTypes = async (content: string): Promise<string[]> => {
  const expanded = await jsonld.expand(JSON.parse(content) as jsonld.JsonLdDocument, {
    documentLoader: noRemoteDocumentLoader,
  })
  if (expanded.length !== 1) return []
  const types = expanded[0]['@type']
  return Array.isArray(types) ? (types as string[]) : []
}

const targetClasses = (shapes: Dataset): Set<string> =>
  new Set([...shapes.match(null, rdf.namedNode(SH_TARGET_CLASS))].map(q => q.object.value))

const mergeShapes = async (shapeTtls: string[]): Promise<Dataset> => {
  const merged = rdf.dataset()
  for (const shapes of await Promise.all(shapeTtls.map(parseTurtle))) merged.addAll(shapes)
  return merged
}

const runValidator = async (shapes: Dataset, data: Dataset): Promise<ShaclValidation> => {
  const report = await new SHACLValidator(shapes, { factory: rdf }).validate(data)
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

export const validateShacl =
  (shapeTtl: string) =>
  async (dataJsonLd: string): Promise<ShaclValidation> => {
    const [shapes, data] = await Promise.all([parseTurtle(shapeTtl), parseJsonLd(dataJsonLd)])
    return runValidator(shapes, data)
  }

/**
 * Validates a document against a set of shapes and refuses a vacuous pass: SHACL conforms when
 * no node is targeted, so the root node must be typed with a class that `rootShapeTtls` target.
 * `rootShapeTtls` defaults to `shapeTtls`; `isRootClass` narrows their target classes further.
 */
export const validateDocument = async (
  dataJsonLd: string,
  shapeTtls: string[],
  {
    rootShapeTtls = shapeTtls,
    isRootClass = () => true,
  }: { rootShapeTtls?: string[]; isRootClass?: (iri: string) => boolean } = {},
): Promise<ShaclValidation> => {
  const [shapes, rootShapes, data, types] = await Promise.all([
    mergeShapes(shapeTtls),
    mergeShapes(rootShapeTtls),
    parseJsonLd(dataJsonLd),
    rootTypes(dataJsonLd),
  ])
  const allowedRoots = new Set([...targetClasses(rootShapes)].filter(isRootClass))
  if (!types.some((type: string) => allowedRoots.has(type))) {
    return {
      conforms: false,
      results: [
        {
          message: `Root node must be a single node typed with one of: ${
            [...allowedRoots].slice(0, 10).join(', ') || '(no known class)'
          }`,
          path: RDF_TYPE,
          severity: SH_VIOLATION,
        },
      ],
    }
  }
  return runValidator(shapes, data)
}
