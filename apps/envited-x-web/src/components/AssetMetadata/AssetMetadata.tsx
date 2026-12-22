import { Badge } from '@envited-x-data-space/design-system'
import type { ReactNode } from 'react'

import { formatBytes, humanizeLdKey } from '../../common/format'
import { DownloadIcon } from '../icons'

/**
 * Generic renderers for a listing's JSON-LD asset metadata (domain metadata like
 * hdmap:/scenario:, plus the file manifest). Prefix-agnostic: sections are the
 * `*:has<X>` nodes under `*:hasDataResourceExtension`.
 */

type LdNode = Record<string, unknown>

const unwrap = (value: unknown): unknown =>
  value && typeof value === 'object' && '@value' in (value as LdNode) ? (value as LdNode)['@value'] : value

const isMeta = (key: string) => key.startsWith('@')

const findBySuffix = (node: LdNode | undefined, suffix: string): unknown =>
  node ? Object.entries(node).find(([key]) => key.endsWith(suffix))?.[1] : undefined

const LONG_TEXT_LIMIT = 200

/** Collapse walls of text (long enumerations etc.) behind a summary. */
const collapsible = (text: string): ReactNode =>
  text.length <= LONG_TEXT_LIMIT ? (
    text
  ) : (
    <details>
      <summary className="cursor-pointer text-brand-700 hover:underline">{text.slice(0, 120)}…</summary>
      <span className="mt-1 block">{text}</span>
    </details>
  )

const renderValue = (value: unknown): ReactNode => {
  const v = unwrap(value)
  if (v == null) return null
  if (Array.isArray(v)) return collapsible(v.map(item => String(unwrap(item))).join(', '))
  if (typeof v === 'object') {
    const node = v as LdNode
    if ('@id' in node && Object.keys(node).filter(k => !isMeta(k)).length === 0) return String(node['@id'])
    // Range-ish node (e.g. hdmap:Range2D) → "min – max"
    const min = unwrap(findBySuffix(node, ':min'))
    const max = unwrap(findBySuffix(node, ':max'))
    if (min != null && max != null) return `${String(min)} – ${String(max)}`
    return (
      <dl className="mt-1 space-y-1 border-l-2 border-slate-100 pl-3">
        {Object.entries(node)
          .filter(([key]) => !isMeta(key))
          .map(([key, nested]) => (
            <div key={key} className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-4">
              <dt className="text-slate-500">{humanizeLdKey(key)}</dt>
              <dd className="min-w-0 break-words text-slate-800">{renderValue(nested)}</dd>
            </div>
          ))}
      </dl>
    )
  }
  return collapsible(String(v))
}

const isPlainNode = (v: unknown): v is LdNode => v != null && typeof v === 'object' && !Array.isArray(v)

/** Two-level nesting (e.g. Georeference → ProjectLocation → BoundingBox) needs the full row. */
const hasNestedNode = (value: unknown): boolean => {
  const v = unwrap(value)
  if (!isPlainNode(v)) return false
  return Object.entries(v).some(([key, nested]) => {
    if (isMeta(key)) return false
    const n = unwrap(nested)
    return isPlainNode(n) && Object.keys(n).some(k => !isMeta(k))
  })
}

/** Staging-inspired reading order; unknown sections trail in source order. */
const SECTION_ORDER = [':hasContent', ':hasQuantity', ':hasQuality', ':hasDataSource', ':hasGeoreference']

const sectionRank = (key: string): number => {
  const index = SECTION_ORDER.findIndex(suffix => key.endsWith(suffix))
  return index === -1 ? SECTION_ORDER.length : index
}

interface MetadataSectionsProps {
  domainMetadata: LdNode
}

export const MetadataSections = ({ domainMetadata }: MetadataSectionsProps) => {
  const extension = findBySuffix(domainMetadata, ':hasDataResourceExtension') as LdNode | undefined
  if (!extension) return null
  const sections = Object.entries(extension)
    .filter(
      ([key, value]) =>
        !isMeta(key) &&
        // Format lives in the "Asset information" card — don't repeat it here
        !key.endsWith(':hasFormat') &&
        value != null &&
        typeof value === 'object' &&
        // Skip empty nodes like { "@type": "scenario:Quality" }
        Object.keys(value as LdNode).some(k => !isMeta(k)),
    )
    .sort(([a], [b]) => sectionRank(a) - sectionRank(b))
  if (sections.length === 0) return null
  return (
    <section>
      <h2 className="text-lg font-semibold">Technical details</h2>
      <div className="mt-4 space-y-8">
        {sections.map(([key, value]) => (
          <section key={key}>
            <h3 className="border-b border-slate-100 pb-2 text-sm font-semibold text-slate-900">
              {humanizeLdKey(key)}
            </h3>
            <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              {Object.entries(value as LdNode)
                .filter(([k]) => !isMeta(k))
                .map(([k, v]) => (
                  <div key={k} className={hasNestedNode(v) ? 'min-w-0 sm:col-span-2' : 'min-w-0'}>
                    <dt className="text-xs font-medium tracking-wide text-slate-500">{humanizeLdKey(k)}</dt>
                    <dd className="mt-0.5 min-w-0 break-words text-slate-800">{renderValue(v)}</dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
      </div>
    </section>
  )
}

const PUBLIC_ACCESS_ROLES = ['envited-x:isPublic', 'manifest:isPublic']

export interface ArtifactRow {
  path: string
  mimeType: string | null
  sizeBytes: number | null
  category: string | null
  isPublic: boolean
}

const toArtifactRow = (link: unknown): ArtifactRow | null => {
  if (!link || typeof link !== 'object') return null
  const node = link as LdNode
  const fileMeta = findBySuffix(node, ':hasFileMetadata') as LdNode | undefined
  const path = unwrap(findBySuffix(fileMeta, ':filePath')) ?? unwrap(findBySuffix(fileMeta, ':filename'))
  if (path == null || String(path).startsWith('https://')) return null
  const category = findBySuffix(node, ':hasCategory') as LdNode | undefined
  const accessRole = findBySuffix(node, ':hasAccessRole') as LdNode | undefined
  const size = unwrap(findBySuffix(fileMeta, ':fileSize'))
  const mime = unwrap(findBySuffix(fileMeta, ':mimeType'))
  return {
    path: String(path).replace(/^\.\//, ''),
    mimeType: mime != null ? String(mime) : null,
    sizeBytes: typeof size === 'number' ? size : null,
    category:
      typeof category?.['@id'] === 'string' ? humanizeLdKey(String(category['@id']).replace(/^.*:is/, '')) : null,
    isPublic: typeof accessRole?.['@id'] === 'string' && PUBLIC_ACCESS_ROLES.includes(String(accessRole['@id'])),
  }
}

/** Every in-archive artifact the manifest lists (own + referenced). */
export const artifactRows = (manifest: LdNode): ArtifactRow[] =>
  [findBySuffix(manifest, ':hasArtifacts'), findBySuffix(manifest, ':hasReferencedArtifacts')]
    .flatMap(group => (Array.isArray(group) ? group : []))
    .map(toArtifactRow)
    .filter((row): row is ArtifactRow => row !== null)

interface ArtifactsListProps {
  rows: ArtifactRow[]
  /** Public download URL for a path, if the API serves it; those rows become links. */
  artifactUrl: (path: string) => string | undefined
}

/** Files inside the asset archive. Public ones link out; the rest need provider access. */
export const ArtifactsList = ({ rows, artifactUrl }: ArtifactsListProps) => {
  if (rows.length === 0) return null
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
      {rows.map(row => {
        const url = artifactUrl(row.path)
        return (
          <li key={row.path} className="flex items-center justify-between gap-4 px-4 py-2.5">
            <span className="min-w-0 truncate font-mono text-xs text-slate-700" title={row.path}>
              {row.path}
            </span>
            <span className="flex shrink-0 items-center gap-3 text-xs text-slate-400">
              {row.category ? <Badge variant="neutral">{row.category}</Badge> : null}
              {row.sizeBytes != null ? formatBytes(row.sizeBytes) : null}
              {url ? (
                <a
                  href={url}
                  className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
                  title={`Download ${row.path}`}
                >
                  <DownloadIcon width={13} height={13} /> Download
                </a>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
