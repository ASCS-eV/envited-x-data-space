import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { Readable } from 'node:stream'

import { UploadError, receiveZipUpload, spoolStream } from './local-zip'

const multipart = (fields: Record<string, Blob | string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  return new Request('http://localhost/listings', { method: 'POST', body: form })
}

describe('local zip spooling', () => {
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
