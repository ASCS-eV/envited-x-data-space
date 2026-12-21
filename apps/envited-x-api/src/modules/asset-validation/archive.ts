import { BlobReader, Entry, ZipReader } from '@zip.js/zip.js'

/**
 * Untrusted zip limits. The archive itself may be large (it lives on disk as a lazy Blob); only the
 * central directory and the small metadata files are ever held in memory, and every inflate is
 * counted against a byte cap, so a header that lies about sizes cannot balloon memory.
 */
export const ZIP_LIMITS = {
  maxEntries: 10_000,
  /** README, manifest, domain metadata (each ~5-20 KB in practice; all of it goes through JSON-LD + SHACL). */
  maxTextBytes: 2 * 1024 * 1024,
  /** A manifest-declared public artifact copied to its own object (streamed, not buffered). */
  maxArtifactBytes: 256 * 1024 * 1024,
}

export type Archive = {
  /** Entries by filename; for a duplicate name the first entry wins. */
  entries: Map<string, Entry>
  fileCount: number
  close: () => Promise<void>
}

export const toBlob = (zip: Blob | Uint8Array): Blob =>
  zip instanceof Blob ? zip : new Blob([zip as BlobPart], { type: 'application/zip' })

/** Reads the central directory once. Throws on a broken archive or one with too many entries. */
export const openArchive = async (zip: Blob | Uint8Array): Promise<Archive> => {
  const reader = new ZipReader(new BlobReader(toBlob(zip)))
  try {
    const list = await reader.getEntries()
    if (list.length > ZIP_LIMITS.maxEntries) {
      throw new Error(`Archive has ${list.length} entries, limit is ${ZIP_LIMITS.maxEntries}`)
    }
    const entries = new Map<string, Entry>()
    for (const entry of list) if (!entries.has(entry.filename)) entries.set(entry.filename, entry)
    return { entries, fileCount: list.filter(entry => !entry.directory).length, close: () => reader.close() }
  } catch (error) {
    await reader.close().catch(() => undefined)
    throw error
  }
}

/** Opens, runs `use`, always closes. */
export const withArchive = async <T>(zip: Blob | Uint8Array, use: (archive: Archive) => Promise<T>): Promise<T> => {
  const archive = await openArchive(zip)
  try {
    return await use(archive)
  } finally {
    await archive.close()
  }
}

export const fileEntry = (archive: Archive, filename: string): Entry | undefined => {
  const entry = archive.entries.get(filename)
  return entry && !entry.directory ? entry : undefined
}

/** Inflates into `sink`, failing as soon as more than `maxBytes` came out. */
export const pipeEntry = async (entry: Entry, sink: WritableStream<Uint8Array>, maxBytes: number) => {
  if (entry.directory || !entry.getData) throw new Error(`Cannot read zip entry ${entry.filename}`)
  if (entry.uncompressedSize > maxBytes) throw new Error(`${entry.filename} exceeds ${maxBytes} bytes`)
  let size = 0
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength
      if (size > maxBytes) throw new Error(`${entry.filename} exceeds ${maxBytes} bytes`)
      controller.enqueue(chunk)
    },
  })
  await Promise.all([entry.getData(counter.writable), counter.readable.pipeTo(sink)])
}

export const readText = async (entry: Entry | undefined, maxBytes = ZIP_LIMITS.maxTextBytes): Promise<string> => {
  if (!entry) throw new Error('Cannot read missing zip entry')
  const chunks: Uint8Array[] = []
  await pipeEntry(entry, new WritableStream({ write: chunk => void chunks.push(chunk) }), maxBytes)
  return Buffer.concat(chunks).toString('utf-8')
}
