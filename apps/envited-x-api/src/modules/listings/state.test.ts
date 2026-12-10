import { LISTING_STATUSES, type ListingStatus } from '@envited-x-data-space/db'

import { canPublish, canRecheck, canUnpublish } from './state'

const allowed = (predicate: (s: ListingStatus) => boolean) => LISTING_STATUSES.filter(predicate)

describe('listing state transitions', () => {
  it('publish only from validated | unpublished', () => {
    expect(allowed(canPublish)).toEqual(['validated', 'unpublished'])
  })

  it('unpublish only from published', () => {
    expect(allowed(canUnpublish)).toEqual(['published'])
  })

  it('recheck only from uploaded | checking | rejected', () => {
    expect(allowed(canRecheck).sort()).toEqual(['checking', 'rejected', 'uploaded'])
  })
})
