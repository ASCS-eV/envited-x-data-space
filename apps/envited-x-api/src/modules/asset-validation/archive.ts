import { BlobReader, Entry, TextWriter, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js'

const toReader = (zip: Uint8Array) =>
  new ZipReader(new BlobReader(new Blob([zip as BlobPart], { type: 'application/zip' })))

export const getEntries = async (zip: Uint8Array): Promise<Entry[]> => {
  const reader = toReader(zip)
  try {
    return await reader.getEntries()
  } finally {
    await reader.close()
  }
}

/** Resolves the entry for `filename` or undefined when missing/unreadable. */
export const extractFromByteArray = async (zip: Uint8Array, filename: string): Promise<Entry | undefined> => {
  try {
    const entries = await getEntries(zip)
    return entries.find(entry => entry.filename === filename)
  } catch {
    return undefined
  }
}

export const read = async (entry: Entry | undefined): Promise<string> => {
  if (!entry || entry.directory) throw new Error(`Cannot read zip entry ${entry?.filename ?? ''}`)
  return entry.getData(new TextWriter())
}

export const readBinary = async (entry: Entry | undefined): Promise<Uint8Array> => {
  if (!entry || entry.directory) throw new Error(`Cannot read zip entry ${entry?.filename ?? ''}`)
  return entry.getData(new Uint8ArrayWriter())
}

export const countAmountOfFilesInZip = async (zip: Uint8Array): Promise<number | undefined> => {
  try {
    const entries = await getEntries(zip)
    return entries.filter(entry => !entry.directory).length
  } catch {
    return undefined
  }
}
