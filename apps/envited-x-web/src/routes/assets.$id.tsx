import { useAuth } from '@envited-x-data-space/auth-web'
import { Badge, Button, Card, Skeleton } from '@envited-x-data-space/design-system'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { toast } from 'sonner'

import { ApiError, api, apiUrl } from '../common/api/client'
import type { ListingArtifact, PublicListingDetail } from '../common/api/types'
import { assetTypeLabel, formatBytes, formatDate, truncateMiddle } from '../common/format'
import { AssetGallery } from '../components/AssetGallery'
import { type ArtifactRow, ArtifactsList, MetadataSections, artifactRows } from '../components/AssetMetadata'
import { CopyButton } from '../components/CopyButton'
import { ArrowLeftIcon, DownloadIcon, ExternalLinkIcon, MailIcon } from '../components/icons'

const FactRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-2 py-1.5">
    <dt className="shrink-0 text-slate-500">{label}</dt>
    <dd className="flex min-w-0 items-center gap-1 text-right text-slate-800">{children}</dd>
  </div>
)

const DetailSkeleton = () => (
  <div className="mx-auto max-w-7xl px-6 py-10">
    <Skeleton className="h-5 w-24" />
    <div className="mt-6 grid gap-x-12 gap-y-10 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <Skeleton className="aspect-[16/10] w-full rounded-xl" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
      <div className="space-y-4 lg:col-span-2">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    </div>
  </div>
)

const normalizePath = (path: string) => path.replace(/^\.\//, '')
const isImage = (artifact: ListingArtifact) => artifact.mimeType.startsWith('image/')

/** Public artifacts as file rows, for listings whose metadata carries no manifest. */
const toRow = (artifact: ListingArtifact): ArtifactRow => ({
  path: normalizePath(artifact.path),
  mimeType: artifact.mimeType,
  sizeBytes: null,
  category: null,
  isPublic: true,
})

/** Link text for a website URL: host without `www.`, else the raw value. */
const websiteLabel = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return url
  }
}

const isHttpUrl = (url: string) => /^https?:\/\//i.test(url)

const saveBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const AssetDetail = () => {
  const { id } = Route.useParams()
  const { profile } = useAuth()

  const { data, isLoading } = useQuery({
    queryKey: ['listing', id],
    queryFn: () => api.get<PublicListingDetail>(`/v1/listings/${encodeURIComponent(id)}`),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
  })

  const download = useMutation({
    mutationFn: () => api.download(`/v1/listings/${encodeURIComponent(id)}/download`),
    onSuccess: blob => saveBlob(blob, `${(data?.title ?? id).replace(/[^\w.-]+/g, '_')}.zip`),
    onError: err => {
      if (err instanceof ApiError && err.status === 403) {
        toast.error('Only members of the providing organisation can download this asset')
      } else toast.error(err instanceof Error ? err.message : 'Download failed')
    },
  })

  if (isLoading) return <DetailSkeleton />
  if (!data)
    return (
      <div className="mx-auto max-w-3xl px-6 py-20 text-center">
        <p className="text-lg font-medium text-slate-700">Listing not found</p>
        <p className="mt-2 text-sm text-slate-500">It may have been unpublished or never existed.</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/assets">Browse all assets</Link>
        </Button>
      </div>
    )

  const { seller } = data
  const asset = data.metadata?.asset ?? null
  const domainMetadata = asset?.domainMetadata
  const manifest = asset?.manifest
  const readme = typeof asset?.readme === 'string' ? asset.readme : null
  const title = data.title ?? 'Untitled asset'

  const artifacts = data.artifacts ?? []
  const images = artifacts.filter(isImage).map(a => apiUrl(a.url))
  const urlByPath = new Map(artifacts.map(a => [normalizePath(a.path), apiUrl(a.url)]))
  // Full archive inventory from the manifest when present; else just the public non-image downloads.
  const fileRows = manifest ? artifactRows(manifest) : artifacts.filter(a => !isImage(a)).map(toRow)
  const isOwnOrg = profile?.orgId === seller.id

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <Link to="/assets" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeftIcon /> All assets
      </Link>

      <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-5 lg:grid-rows-[auto_1fr]">
        {/* Explicit grid placement: title reads first on mobile, sits right of the hero on desktop. */}
        <header className="lg:col-span-2 lg:col-start-4 lg:row-start-1">
          <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">
            by <span className="font-medium text-slate-700">{seller.name}</span>
            {' · '}published {formatDate(data.publishedAt)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.assetType ? <Badge variant="brand">{assetTypeLabel(data.assetType)}</Badge> : null}
            {data.format ? (
              <Badge variant="neutral">
                {data.format}
                {data.formatVersion ? ` ${data.formatVersion}` : ''}
              </Badge>
            ) : null}
          </div>
          {data.description ? (
            <p className="mt-4 text-sm leading-relaxed whitespace-pre-line text-slate-600">{data.description}</p>
          ) : null}
        </header>

        <div className="space-y-10 lg:col-span-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <AssetGallery images={images} seed={data.id} assetType={data.assetType} />

          {domainMetadata ? <MetadataSections domainMetadata={domainMetadata} /> : null}

          {fileRows.length > 0 ? (
            <section>
              <h2 className="text-lg font-semibold">{manifest ? 'Included files' : 'Public files'}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {manifest
                  ? 'Contents of the asset archive per its manifest. Public files can be downloaded directly; contact the provider to arrange access to the rest.'
                  : 'Files the provider made publicly available.'}
              </p>
              <div className="mt-4">
                <ArtifactsList rows={fileRows} artifactUrl={path => urlByPath.get(path)} />
              </div>
            </section>
          ) : null}

          {readme ? (
            <details className="group">
              <summary className="cursor-pointer text-lg font-semibold marker:text-slate-400">README</summary>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-50 p-4 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                {readme}
              </pre>
            </details>
          ) : null}
        </div>

        <aside className="space-y-6 self-start lg:col-span-2 lg:col-start-4 lg:row-start-2">
          <Card className="p-6">
            <h2 className="text-sm font-semibold">Provider</h2>
            <p className="mt-2 font-medium text-slate-800">{seller.name}</p>
            {seller.website && isHttpUrl(seller.website) ? (
              <a
                href={seller.website}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline"
              >
                {websiteLabel(seller.website)}
                <ExternalLinkIcon width={12} height={12} />
              </a>
            ) : null}
            <p className="mt-3 text-xs text-slate-400">
              Terms, pricing and access are negotiated directly with the provider.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {seller.contactEmail ? (
                <Button asChild className="w-full">
                  <a href={`mailto:${seller.contactEmail}?subject=${encodeURIComponent(`ENVITED-X: ${title}`)}`}>
                    <MailIcon /> Contact provider
                  </a>
                </Button>
              ) : null}
              {isOwnOrg ? (
                <Button
                  variant="secondary"
                  onClick={() => download.mutate()}
                  disabled={download.isPending}
                  className="w-full"
                >
                  <DownloadIcon /> {download.isPending ? 'Downloading…' : 'Download asset'}
                </Button>
              ) : null}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-semibold">Asset information</h2>
            <dl className="mt-3 divide-y divide-slate-100 text-xs">
              {data.assetType ? <FactRow label="Type">{assetTypeLabel(data.assetType)}</FactRow> : null}
              {data.format ? <FactRow label="Format">{data.format}</FactRow> : null}
              {data.formatVersion ? <FactRow label="Format version">{data.formatVersion}</FactRow> : null}
              {data.assetSizeBytes != null ? (
                <FactRow label="Archive size">{formatBytes(data.assetSizeBytes)}</FactRow>
              ) : null}
              {data.assetSha256 ? (
                <FactRow label="SHA-256">
                  <span className="truncate font-mono" title={data.assetSha256}>
                    {truncateMiddle(data.assetSha256)}
                  </span>
                  <CopyButton value={data.assetSha256} label="Copy asset checksum" />
                </FactRow>
              ) : null}
              <FactRow label="Published">{formatDate(data.publishedAt)}</FactRow>
            </dl>
          </Card>

          {data.license ? (
            <Card className="p-6">
              <h2 className="text-sm font-semibold">License</h2>
              <p className="mt-2 line-clamp-6 text-xs leading-relaxed whitespace-pre-line text-slate-600">
                {data.license}
              </p>
              {data.license.length > 400 ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-brand-700 hover:underline">
                    Read full license
                  </summary>
                  <p className="mt-2 max-h-80 overflow-y-auto text-xs leading-relaxed whitespace-pre-line text-slate-600">
                    {data.license}
                  </p>
                </details>
              ) : null}
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  )
}

export const Route = createFileRoute('/assets/$id')({
  component: AssetDetail,
})
