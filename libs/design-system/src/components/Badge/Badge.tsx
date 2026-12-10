import { type VariantProps, cva } from 'class-variance-authority'
import * as React from 'react'

import { cn } from '../../utils/cn'

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      variant: {
        brand: 'bg-brand-100 text-brand-800',
        neutral: 'bg-slate-100 text-slate-700',
        success: 'bg-green-100 text-green-800',
        warning: 'bg-yellow-100 text-yellow-800',
        danger: 'bg-red-100 text-red-800',
        outline: 'border border-slate-300 text-slate-600',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
)

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>

export const Badge = ({ className, variant, ...props }: BadgeProps) => (
  <span className={cn(badgeVariants({ variant }), className)} {...props} />
)
