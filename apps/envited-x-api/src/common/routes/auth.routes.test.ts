import { sanitizeReturnTo } from './auth.routes'

describe('sanitizeReturnTo', () => {
  it('keeps relative in-app paths', () => {
    expect(sanitizeReturnTo('/dashboard/assets?listing=1')).toBe('/dashboard/assets?listing=1')
  })

  it.each([
    undefined,
    '',
    'dashboard',
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    `/${'a'.repeat(512)}`,
    '/a\nb',
  ])('rejects %p', value => expect(sanitizeReturnTo(value)).toBeNull())
})
