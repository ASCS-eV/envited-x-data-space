import type { ListingStatus } from '@envited-x-data-space/db'

/**
 * Listing state machine: upload → uploaded → checking → validated | rejected;
 * recheck from uploaded | rejected | checking; publish from validated | unpublished;
 * unpublish from published. Re-publish reuses the row.
 */
export const RECHECKABLE_STATUSES: readonly ListingStatus[] = ['uploaded', 'rejected', 'checking']
export const PUBLISHABLE_STATUSES: readonly ListingStatus[] = ['validated', 'unpublished']
export const UNPUBLISHABLE_STATUSES: readonly ListingStatus[] = ['published']

export const canRecheck = (status: ListingStatus) => RECHECKABLE_STATUSES.includes(status)
export const canPublish = (status: ListingStatus) => PUBLISHABLE_STATUSES.includes(status)
export const canUnpublish = (status: ListingStatus) => UNPUBLISHABLE_STATUSES.includes(status)
