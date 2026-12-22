import { BlobReader, Entry, ZipReader } from '@zip.js/zip.js'

/**
 * Untrusted zip limits. The archive itself may be large (it lives on disk as a lazy Blob); only the
 * central directory and the small metadata files are ever held in memory, and every inflate is
 * counted against a byte cap, so a header that lies about sizes cannot balloon memory.
 */
export const ZIP_LIMITS = {
  maxEntries: 10_000,
  /** zip.js reads the whole central directory into one buffer before yielding any entry. */
  maxCentralDirectoryBytes: 8 * 1024 * 1024,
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

const EOCD = { signature: 0x06054b50, length: 22, maxComment: 0xffff }
const ZIP64_LOCATOR = { signature: 0x07064b50, length: 20 }
const ZIP64_EOCD = { signature: 0x06064b50, length: 56 }

const view = async (blob: Blob, start: number, length: number) =>
  new DataView(await blob.slice(start, start + length).arrayBuffer())

const toSafe = (value: bigint) => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Invalid zip: size field out of range')
  return Number(value)
}

/**
 * Reads the end-of-central-directory record (zip64 too) and refuses, before zip.js allocates anything,
 * an archive that declares too many entries or too large a directory. The directory must sit directly
 * before the end record, as every normal zip writer produces it: zip.js re-derives offset and length
 * when they do not line up, which would make the declared size meaningless.
 */
export const checkCentralDirectory = async (blob: Blob): Promise<void> => {
  const tail = Math.min(blob.size, EOCD.length + EOCD.maxComment)
  const window = await view(blob, blob.size - tail, tail)
  let at = -1
  for (let i = tail - EOCD.length; i >= 0; i--) {
    if (window.getUint32(i, true) === EOCD.signature) {
      at = i
      break
    }
  }
  if (at < 0) throw new Error('Invalid zip: end of central directory not found')
  const eocdOffset = blob.size - tail + at

  let entries = window.getUint16(at + 10, true)
  let size = window.getUint32(at + 12, true)
  let offset = window.getUint32(at + 16, true)
  let directoryEnd = eocdOffset
  if (entries === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    const locatorOffset = eocdOffset - ZIP64_LOCATOR.length
    const locator = locatorOffset >= 0 ? await view(blob, locatorOffset, ZIP64_LOCATOR.length) : undefined
    if (locator?.getUint32(0, true) !== ZIP64_LOCATOR.signature) throw new Error('Invalid zip: zip64 locator missing')
    const recordOffset = toSafe(locator.getBigUint64(8, true))
    const record = await view(blob, recordOffset, ZIP64_EOCD.length)
    if (record.byteLength < ZIP64_EOCD.length || record.getUint32(0, true) !== ZIP64_EOCD.signature) {
      throw new Error('Invalid zip: zip64 end record missing')
    }
    if (recordOffset + 12 + toSafe(record.getBigUint64(4, true)) !== locatorOffset) {
      throw new Error('Invalid zip: zip64 end record misplaced')
    }
    entries = toSafe(record.getBigUint64(32, true))
    size = toSafe(record.getBigUint64(40, true))
    offset = toSafe(record.getBigUint64(48, true))
    directoryEnd = recordOffset
  }

  if (entries > ZIP_LIMITS.maxEntries) {
    throw new Error(`Archive has ${entries} entries, limit is ${ZIP_LIMITS.maxEntries}`)
  }
  if (size > ZIP_LIMITS.maxCentralDirectoryBytes) {
    throw new Error(`Archive directory is ${size} bytes, limit is ${ZIP_LIMITS.maxCentralDirectoryBytes}`)
  }
  if (offset + size !== directoryEnd) throw new Error('Invalid zip: central directory not where declared')
}

/** Reads the central directory once. Throws on a broken archive or one over the directory limits. */
export const openArchive = async (zip: Blob | Uint8Array): Promise<Archive> => {
  const blob = toBlob(zip)
  await checkCentralDirectory(blob)
  const reader = new ZipReader(new BlobReader(blob))
  try {
    const entries = new Map<string, Entry>()
    let count = 0
    let fileCount = 0
    // defence in depth: stop materialising entries at the cap even if the end record lied
    for await (const entry of reader.getEntriesGenerator()) {
      if (++count > ZIP_LIMITS.maxEntries) {
        throw new Error(`Archive has more than ${ZIP_LIMITS.maxEntries} entries`)
      }
      if (!entry.directory) fileCount++
      if (!entries.has(entry.filename)) entries.set(entry.filename, entry)
    }
    return { entries, fileCount, close: () => reader.close() }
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
