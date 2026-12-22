import { clampLimit, decodeCursor, encodeCursor } from './cursor'

describe('listing keyset cursor', () => {
  const position = { publishedAt: new Date('2026-09-26T10:11:12.345Z'), id: '4f9b6a1e-0000-4000-8000-000000000001' }

  it('round-trips and is opaque', () => {
    const cursor = encodeCursor(position)
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(cursor).not.toContain(position.id)
    expect(decodeCursor(cursor)).toEqual(position)
  })

  it.each([
    ['garbage', 'not-a-cursor'],
    ['bad uuid', Buffer.from('2026-09-26T10:11:12.345Z|nope').toString('base64url')],
    ['bad date', Buffer.from('yesterday|4f9b6a1e-0000-4000-8000-000000000001').toString('base64url')],
    ['extra part', Buffer.from(`${position.publishedAt.toISOString()}|${position.id}|x`).toString('base64url')],
    ['empty', ''],
  ])('rejects %s', (_label, cursor) => {
    expect(decodeCursor(cursor)).toBeNull()
  })

  it('clamps limit to 1..200, default 50', () => {
    expect(clampLimit(undefined)).toBe(50)
    expect(clampLimit(0)).toBe(1)
    expect(clampLimit(-5)).toBe(1)
    expect(clampLimit(1000)).toBe(200)
    expect(clampLimit(20)).toBe(20)
  })
})
