import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'

import { UploadError, receiveZipUpload, spoolStream } from './local-zip'

const multipart = (fields: Record<string, Blob | string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  return new Request('http://localhost/listings', { method: 'POST', body: form })
}

const spools = () => readdirSync(tmpdir()).filter(name => name.startsWith('envited-x-zip-'))

/** A multipart body whose stream fails (or just ends) after the file part has started. */
const brokenUpload = (ending: 'error' | 'truncate') => {
  const boundary = 'xBOUNDARYx'
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.zip"\r\nContent-Type: application/zip\r\n\r\n`
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(head + 'partial-bytes'))
      setTimeout(() => (ending === 'error' ? controller.error(new Error('client aborted')) : controller.close()), 10)
    },
  })
  return new Request('http://localhost/listings', {
    method: 'POST',
    body,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    duplex: 'half',
  } as RequestInit)
}

describe('local zip spooling', () => {
  let before: string[]
  beforeEach(() => (before = spools()))
  const leftovers = () => spools().filter(name => !before.includes(name))

  it('streams the file field to disk with size and sha256', async () => {
    const zip = await receiveZipUpload(multipart({ note: 'x', file: new Blob(['zip-bytes']) }), 1024)
    try {
      expect(readFileSync(zip.path, 'utf-8')).toBe('zip-bytes')
      expect(zip.size).toBe(9)
      expect(zip.sha256).toBe(createHash('sha256').update('zip-bytes').digest('hex'))
      expect(await (await zip.blob()).text()).toBe('zip-bytes')
    } finally {
      await zip.dispose()
    }
    expect(existsSync(zip.path)).toBe(false)
  })

  it('refuses a file over the cap and leaves nothing behind', async () => {
    const error = await receiveZipUpload(multipart({ file: new Blob(['x'.repeat(2048)]) }), 1024).catch(e => e)
    expect(error).toBeInstanceOf(UploadError)
    expect(error.code).toBe('too_large')
    expect(leftovers()).toEqual([])
  })

  it('stops reading a large chunked body once over the cap', async () => {
    const chunk = new Uint8Array(64 * 1024)
    let sent = 0
    const boundary = 'xBOUNDARYx'
    const enc = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start: c =>
        c.enqueue(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.zip"\r\n\r\n`)),
      pull: c => {
        sent += chunk.byteLength
        if (sent > 64 * 1024 * 1024) c.close()
        else c.enqueue(chunk)
      },
    })
    const request = new Request('http://localhost/listings', {
      method: 'POST',
      body,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      duplex: 'half',
    } as RequestInit)
    expect(await receiveZipUpload(request, 1024 * 1024).catch(e => e)).toMatchObject({ code: 'too_large' })
    expect(sent).toBeLessThan(8 * 1024 * 1024)
    expect(leftovers()).toEqual([])
  })

  it('refuses a declared Content-Length over the cap without reading the body', async () => {
    const request = multipart({ file: new Blob(['x']) })
    const headers = new Headers(request.headers)
    headers.set('content-length', String(10 * 1024 * 1024))
    const big = new Request(request.url, { method: 'POST', headers, body: request.body, duplex: 'half' } as RequestInit)
    expect(await receiveZipUpload(big, 1024).catch(e => e)).toMatchObject({ code: 'too_large' })
  })

  it.each(['error', 'truncate'] as const)('maps a body that ends in %s to invalid_body and cleans up', async ending => {
    const error = await receiveZipUpload(brokenUpload(ending), 1024).catch(e => e)
    expect(error).toBeInstanceOf(UploadError)
    expect(error.code).toBe('invalid_body')
    expect(leftovers()).toEqual([])
  })

  it('refuses a body without a file field', async () => {
    const error = await receiveZipUpload(multipart({ note: 'x' }), 1024).catch(e => e)
    expect(error).toMatchObject({ code: 'invalid_body' })
  })

  it('refuses a non-multipart body', async () => {
    const request = new Request('http://localhost/listings', { method: 'POST', body: 'raw' })
    expect(await receiveZipUpload(request, 1024).catch(e => e)).toMatchObject({ code: 'invalid_body' })
  })

  it('spools an arbitrary stream (recheck from S3)', async () => {
    const zip = await spoolStream(Readable.from([Buffer.from('ab'), Buffer.from('cd')]))
    try {
      expect(zip.size).toBe(4)
      expect(readFileSync(zip.path, 'utf-8')).toBe('abcd')
    } finally {
      await zip.dispose()
    }
  })
})
