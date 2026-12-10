import jsonld from 'jsonld'
import { Parser, Writer } from 'n3'

/**
 * Metadata embeds uploaded (untrusted) JSON-LD → never dereference remote
 * @context URLs (SSRF). Inline prefix maps, as the asset schemas use, work.
 */
const noRemoteDocumentLoader = async (url: string): Promise<never> => {
  throw new Error(`remote JSON-LD context not allowed: ${url}`)
}

/**
 * Convert a JSON-LD document into Turtle for ingestion into Fuseki.
 * Throws if parsing fails — callers log and move on.
 * Note: n3's Writer requires real DataFactory terms (plain {termType,value}
 * objects are silently dropped), hence parsing the N-Quads with n3 itself.
 */
export const jsonLdToTurtle = async (doc: unknown): Promise<string> => {
  const nquads = (await jsonld.toRDF(doc as jsonld.JsonLdDocument, {
    format: 'application/n-quads',
    documentLoader: noRemoteDocumentLoader,
  })) as string
  const quads = new Parser({ format: 'N-Quads' }).parse(nquads)

  return new Promise((resolve, reject) => {
    const writer = new Writer({ format: 'text/turtle' })
    // Drop graph terms: Fuseki graph placement comes from the PUT ?graph= param.
    for (const q of quads) writer.addQuad(q.subject, q.predicate, q.object)
    writer.end((err, result) => (err ? reject(err) : resolve(result)))
  })
}
