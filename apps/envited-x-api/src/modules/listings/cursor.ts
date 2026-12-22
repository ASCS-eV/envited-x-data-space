import { z } from 'zod'

/** Keyset position for `ORDER BY published_at DESC, id DESC`. */
export interface ListingCursor {
  publishedAt: Date
  id: string
}

/** Opaque base64url of `<publishedAt ISO>|<id>`. */
export const encodeCursor = ({ publishedAt, id }: ListingCursor): string =>
  Buffer.from(`${publishedAt.toISOString()}|${id}`, 'utf8').toString('base64url')

export const decodeCursor = (cursor: string): ListingCursor | null => {
  const [iso, id, ...rest] = Buffer.from(cursor, 'base64url').toString('utf8').split('|')
  if (rest.length > 0 || !iso || !id || !z.uuid().safeParse(id).success) return null
  const publishedAt = new Date(iso)
  if (Number.isNaN(publishedAt.getTime()) || publishedAt.toISOString() !== iso) return null
  return { publishedAt, id }
}

export const DEFAULT_PAGE_LIMIT = 50
export const MAX_PAGE_LIMIT = 200

export const clampLimit = (limit: number | undefined) =>
  Math.min(MAX_PAGE_LIMIT, Math.max(1, Math.trunc(limit ?? DEFAULT_PAGE_LIMIT)))
