/**
 * Data lake storage. Thin S3 wrapper (Garage in dev) so the backend can later
 * be swapped for an encrypted store without touching callers.
 */
import { DeleteObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { Upload } from '@aws-sdk/lib-storage'
import { Readable } from 'node:stream'

import { config } from '../config'

let client: S3Client | null = null

const getClient = (): S3Client => {
  if (client) return client
  client = new S3Client({
    endpoint: config.s3.endpoint,
    region: config.s3.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.s3.accessKey,
      secretAccessKey: config.s3.secretKey,
    },
  })
  return client
}

export const putObject = async (key: string, body: Readable | Uint8Array, contentType?: string): Promise<void> => {
  const upload = new Upload({
    client: getClient(),
    params: {
      Bucket: config.s3.bucket,
      Key: key,
      Body: body,
      ContentType: contentType ?? 'application/octet-stream',
    },
  })
  await upload.done()
}

export const getObjectStream = async (key: string): Promise<{ stream: Readable; contentLength?: number }> => {
  const res = await getClient().send(new GetObjectCommand({ Bucket: config.s3.bucket, Key: key }))
  if (!res.Body) throw new Error(`Empty body for object ${key}`)
  return { stream: res.Body as Readable, contentLength: res.ContentLength }
}

export const deleteObject = async (key: string): Promise<void> => {
  await getClient().send(new DeleteObjectCommand({ Bucket: config.s3.bucket, Key: key }))
}
