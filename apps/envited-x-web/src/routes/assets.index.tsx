import { Card, Input, Skeleton, cn } from '@envited-x-data-space/design-system'
import { useInfiniteQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'

import { api } from '../common/api/client'
import type { ListingPage, PublicListing } from '../common/api/types'
import { assetTypeLabel } from '../common/format'
import { ListingGrid } from '../components/ListingGrid'
import { SearchIcon } from '../components/icons'

type Sort = 'newest' | 'title'

const SORTS: Array<{ value: Sort; label: string }> = [
  { value: 'newest', label: 'Newest' },
  { value: 'title', label: 'Title' },
]

// Search, filters and sorting are client-side over the WHOLE catalog: every page is
// fetched up front (API max page size) so a match on page 3 is never invisible.
const PAGE_SIZE = 200
const MAX_PAGES = 25

const matchesQuery = (listing: PublicListing, query: string): boolean => {
  const haystack = [
    listing.title,
    listing.description,
    listing.seller.name,
    listing.assetType,
    listing.assetType ? assetTypeLabel(listing.assetType) : null,
    listing.format,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(query)
}

const compare = (sort: Sort) => (a: PublicListing, b: PublicListing) => {
  switch (sort) {
    case 'title':
      return (a.title ?? '').localeCompare(b.title ?? '')
    default:
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  }
}

const SkeletonGrid = () => (
  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: 6 }, (_, i) => (
      <Card key={i} className="overflow-hidden">
        <Skeleton className="h-36 w-full rounded-none" />
        <div className="space-y-2 p-4">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-full" />
        </div>
      </Card>
    ))}
  </div>
)

const AssetsList = () => {
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('newest')

  const {
    data: pages,
    isLoading,
    error,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useInfiniteQuery({
    queryKey: ['listings'],
    queryFn: ({ pageParam }) =>
      api.get<ListingPage>(
        `/v1/listings?limit=${PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor,
  })
  const pageCount = pages?.pages.length ?? 0
  const complete = !hasNextPage || pageCount >= MAX_PAGES
  useEffect(() => {
    if (!complete && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage()
  }, [complete, isFetchingNextPage, isFetchNextPageError, fetchNextPage, pageCount])
  const data = useMemo(() => pages?.pages.flatMap(p => p.items), [pages])

  const formats = useMemo(() => [...new Set((data ?? []).map(l => l.format).filter((f): f is string => !!f))], [data])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data ?? [])
      .filter(l => (q ? matchesQuery(l, q) : true))
      .filter(l => (format ? l.format === format : true))
      .sort(compare(sort))
  }, [data, query, format, sort])

  return (
    <section className="mx-auto max-w-7xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">ENVITED-X data catalog</h1>
          <p className="mt-1 text-sm text-slate-500">
            Simulation assets published by ENVITED-X organisations — no account needed to browse.
          </p>
        </div>
        {data ? (
          <p className="text-sm text-slate-500">
            {visible.length === data.length ? `${data.length} assets` : `${visible.length} of ${data.length} assets`}
            {complete
              ? ''
              : isFetchNextPageError
              ? ' · some listings could not be loaded'
              : ' · loading the full catalog…'}
          </p>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search title, provider, type, format…"
            className="pl-9"
          />
        </div>
        {formats.map(f => (
          <button
            key={f}
            type="button"
            onClick={() => setFormat(format === f ? null : f)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm transition-colors',
              format === f
                ? 'border-brand-500 bg-brand-500 text-white'
                : 'border-slate-300 text-slate-600 hover:border-brand-300 hover:text-slate-900',
            )}
          >
            {f}
          </button>
        ))}
        <select
          value={sort}
          onChange={e => setSort(e.target.value as Sort)}
          className="ml-auto h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700"
          aria-label="Sort listings"
        >
          {SORTS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-8">
        {isLoading ? <SkeletonGrid /> : null}
        {isFetchNextPageError ? (
          <Card className="p-10 text-center text-sm text-red-600">
            <p>Some listings could not be loaded. Search results may be incomplete.</p>
            <button
              type="button"
              className="mt-2 underline"
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
            >
              {isFetchingNextPage ? 'Retrying…' : 'Retry'}
            </button>
          </Card>
        ) : error ? (
          <Card className="p-10 text-center text-sm text-red-600">Could not load listings. Please retry shortly.</Card>
        ) : null}
        {data && complete && visible.length === 0 ? (
          <Card className="p-14 text-center">
            <p className="font-medium text-slate-700">
              {data.length === 0 ? 'No assets published yet' : 'No assets match your filters'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {data.length === 0 ? (
                'Check back soon — new listings appear here as they are published.'
              ) : (
                <button
                  type="button"
                  className="text-brand-700 hover:underline"
                  onClick={() => {
                    setQuery('')
                    setFormat(null)
                  }}
                >
                  Clear search and filters
                </button>
              )}
            </p>
          </Card>
        ) : null}
        {visible.length > 0 ? <ListingGrid listings={visible} /> : null}
        {data && !complete && visible.length === 0 ? <SkeletonGrid /> : null}
      </div>
    </section>
  )
}

export const Route = createFileRoute('/assets/')({
  component: AssetsList,
})
