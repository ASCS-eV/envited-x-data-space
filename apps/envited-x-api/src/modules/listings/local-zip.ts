import busboy from 'busboy'
import { createHash } from 'node:crypto'
import { createWriteStream, openAsBlob } from 'node:fs'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'

/**
 * An asset zip spooled to local disk: uploads and rechecks never hold the archive in memory.
 * `blob` is disk-backed (lazy reads), `dispose` removes the file.
 */
export type LocalZip = {
  path: string
  sha256: string
  size: number
  blob: () => Promise<Blob>
  dispose: () => Promise<void>
}

export class UploadError extends Error {
  constructor(readonly code: 'too_large' | 'invalid_body', message: string) {
    super(message)
  }
}

const PREFIX = 'envited-x-zip-'

/** Boot-time sweep of spools a crashed process left behind (no request is in flight yet). */
export const purgeStaleSpools = async (): Promise<number> => {
  const stale = (await readdir(tmpdir())).filter(name => name.startsWith(PREFIX))
  await Promise.all(stale.map(name => rm(path.join(tmpdir(), name), { recursive: true, force: true })))
  return stale.length
}

const spool = async (source: Readable, maxBytes: number): Promise<LocalZip> => {
  const dir = await mkdtemp(path.join(tmpdir(), PREFIX))
  const file = path.join(dir, 'asset.zip')
  const dispose = () => rm(dir, { recursive: true, force: true })
  const hash = createHash('sha256')
  let size = 0
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.byteLength
      if (size > maxBytes) return callback(new UploadError('too_large', 'Upload exceeds size limit'))
      hash.update(chunk)
      callback(null, chunk)
    },
  })
  try {
    await pipeline(source, meter, createWriteStream(file))
  } catch (error) {
    await dispose()
    throw error
  }
  return {
    path: file,
    sha256: hash.digest('hex'),
    size,
    blob: () => openAsBlob(file, { type: 'application/zip' }),
    dispose,
  }
}

/** Spools any byte stream (e.g. an S3 object for recheck). */
export const spoolStream = (source: Readable, maxBytes = Number.MAX_SAFE_INTEGER) => spool(source, maxBytes)

/** Room for multipart boundaries and part headers on top of the file itself. */
const MULTIPART_SLACK = 64 * 1024

const interrupted = () => new UploadError('invalid_body', 'Malformed or interrupted multipart body')

/**
 * Streams the multipart field `file` of `request` to disk; other fields are ignored. Never buffers the
 * body: a declared Content-Length over the cap is refused up front, a chunked body is cut off by the
 * spool's byte meter. Any failure (abort, truncation, oversize) removes the partial spool.
 */
export const receiveZipUpload = async (request: Request, maxBytes: number): Promise<LocalZip> => {
  const contentType = request.headers.get('content-type') ?? ''
  if (!request.body || !contentType.startsWith('multipart/form-data')) {
    throw new UploadError('invalid_body', 'Multipart field "file" (asset zip) required')
  }
  const declared = Number(request.headers.get('content-length') ?? NaN)
  if (declared > maxBytes + MULTIPART_SLACK) throw new UploadError('too_large', 'Upload exceeds size limit')

  let parser: busboy.Busboy
  try {
    parser = busboy({ headers: { 'content-type': contentType }, limits: { files: 1 } })
  } catch {
    throw interrupted()
  }

  let pending: Promise<LocalZip> | undefined
  parser.on('file', (field, stream) => {
    if (field !== 'file' || pending) {
      stream.resume()
      return
    }
    pending = spool(stream, maxBytes)
    // a failed spool (e.g. too large) stops reading the request instead of draining it
    pending.catch(error => parser.destroy(error))
  })

  try {
    await pipeline(Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>), parser)
  } catch (error) {
    const spoolError = await pending?.then(
      zip => zip.dispose().then(() => undefined),
      (failure: unknown) => failure,
    )
    if (spoolError instanceof UploadError) throw spoolError
    if (error instanceof UploadError) throw error
    throw interrupted()
  }
  if (!pending) throw new UploadError('invalid_body', 'Multipart field "file" (asset zip) required')
  return pending
}
