/**
 * Uploaded JSON-LD is untrusted: never dereference a remote @context (SSRF, hang).
 * Inline prefix maps, as the asset schemas use, need no loader.
 */
export const noRemoteDocumentLoader = async (url: string): Promise<never> => {
  throw new Error(`remote JSON-LD context not allowed: ${url}`)
}
