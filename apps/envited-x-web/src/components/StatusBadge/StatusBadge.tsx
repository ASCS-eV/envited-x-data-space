import { Badge, type BadgeProps } from '@envited-x-data-space/design-system'

import type { ListingStatus } from '../../common/api/types'

interface StatusBadgeProps {
  status: ListingStatus
}

const STATUS: Record<ListingStatus, { label: string; variant: BadgeProps['variant'] }> = {
  uploaded: { label: 'Uploaded', variant: 'neutral' },
  checking: { label: 'Checking', variant: 'warning' },
  validated: { label: 'Validated', variant: 'brand' },
  rejected: { label: 'Rejected', variant: 'danger' },
  published: { label: 'Published', variant: 'success' },
  unpublished: { label: 'Unpublished', variant: 'outline' },
}

export const StatusBadge = ({ status }: StatusBadgeProps) => {
  const { label, variant } = STATUS[status] ?? { label: status, variant: 'neutral' }
  return <Badge variant={variant}>{label}</Badge>
}
