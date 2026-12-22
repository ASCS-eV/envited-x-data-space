import * as React from 'react'

import { cn } from '../../utils/cn'

export const Skeleton = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('animate-pulse rounded-md bg-slate-200', className)} {...props} />
)
