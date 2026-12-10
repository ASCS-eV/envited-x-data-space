import type { PublicListing } from '../../common/api/types'
import { ListingCard } from '../ListingCard'

interface ListingGridProps {
  listings: PublicListing[]
}

export const ListingGrid = ({ listings }: ListingGridProps) => (
  <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
    {listings.map(listing => (
      <ListingCard key={listing.id} listing={listing} />
    ))}
  </ul>
)
