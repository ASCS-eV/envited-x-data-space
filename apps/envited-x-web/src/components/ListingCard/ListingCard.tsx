import { Badge, Card } from '@envited-x-data-space/design-system'
import { Link } from '@tanstack/react-router'

import type { PublicListing } from '../../common/api/types'
import { formatDate } from '../../common/format'
import { AssetVisual } from '../AssetVisual'

interface ListingCardProps {
  listing: PublicListing
}

export const ListingCard = ({ listing }: ListingCardProps) => (
  <li className="list-none">
    <Link to="/assets/$id" params={{ id: listing.id }} className="group block h-full">
      <Card className="flex h-full flex-col overflow-hidden transition-shadow group-hover:border-brand-300 group-hover:shadow-md">
        <AssetVisual seed={listing.id} assetType={listing.assetType} className="h-36 w-full" />
        <div className="flex flex-1 flex-col gap-2 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-medium text-slate-900 group-hover:text-brand-700">
              {listing.title ?? 'Untitled asset'}
            </h3>
            {listing.format ? <Badge variant="brand">{listing.format}</Badge> : null}
          </div>
          <p className="text-xs text-slate-500">{listing.seller.name}</p>
          {listing.description ? <p className="line-clamp-2 text-sm text-slate-600">{listing.description}</p> : null}
          <div className="mt-auto flex items-center justify-end pt-3 text-sm">
            <span className="text-xs text-slate-400">{formatDate(listing.publishedAt)}</span>
          </div>
        </div>
      </Card>
    </Link>
  </li>
)
