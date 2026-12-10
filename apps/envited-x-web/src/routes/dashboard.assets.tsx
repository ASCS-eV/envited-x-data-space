import { useAuth } from '@envited-x-data-space/auth-web'
import { Button, Input } from '@envited-x-data-space/design-system'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { api } from '../common/api/client'
import { isReauthRequired, startReauth } from '../common/api/reauth'
import type { ListingStatus, MyListing, PublishInput } from '../common/api/types'
import { formatDate } from '../common/format'
import { type PendingAction, savePendingAction, takePendingAction } from '../common/pending-action'
import { StatusBadge } from '../components/StatusBadge'

const MY_LISTINGS_KEY = ['my-listings']
const RESUME_PATH = '/dashboard/assets?resume=1'
const PENDING_STATUSES: ListingStatus[] = ['uploaded', 'checking']
const RECHECKABLE_STATUSES: ListingStatus[] = ['uploaded', 'rejected', 'checking']
const PUBLISHABLE_STATUSES: ListingStatus[] = ['validated', 'unpublished']

const errMsg = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

type ListingActionVars = PendingAction & {
  /** Replay after a reauth round trip — never start another one (avoids redirect loops). */
  isResume?: boolean
}

/**
 * Publish/unpublish. Both need a fresh login: on `reauth_required` the action is
 * parked in sessionStorage and replayed when the login redirects back (`?resume=1`).
 */
const useListingAction = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: ListingActionVars) =>
      vars.action === 'publish'
        ? api.post<MyListing>(`/v1/listings/${vars.listingId}/publish`, vars.form)
        : api.post<MyListing>(`/v1/listings/${vars.listingId}/unpublish`, {}),
    onSuccess: (_listing, vars) => {
      void qc.invalidateQueries({ queryKey: MY_LISTINGS_KEY })
      void qc.invalidateQueries({ queryKey: ['listings'] })
      void qc.invalidateQueries({ queryKey: ['listing', vars.listingId] })
      toast.success(vars.action === 'publish' ? 'Listing published to the catalog' : 'Listing unpublished')
    },
    onError: (err, vars) => {
      if (isReauthRequired(err) && !vars.isResume) {
        savePendingAction(
          vars.action === 'publish'
            ? { listingId: vars.listingId, action: 'publish', form: vars.form }
            : { listingId: vars.listingId, action: 'unpublish' },
        )
        toast.info('Please confirm your sign-in with SimpulseID to continue…')
        startReauth(RESUME_PATH)
        return
      }
      if (isReauthRequired(err)) {
        toast.error('Your sign-in is not recent enough. Sign out, sign in again and retry.')
        return
      }
      toast.error(errMsg(err, vars.action === 'publish' ? 'Publish failed' : 'Unpublish failed'))
    },
  })
}

const UploadZone = ({ onUpload, isUploading }: { onUpload: (file: File) => void; isUploading: boolean }) => {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className="mb-6 rounded-lg border-2 border-dashed border-slate-300 p-6 text-center">
      <input
        ref={inputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={e => {
          const file = e.target.files?.[0]
          if (file) onUpload(file)
          e.target.value = ''
        }}
      />
      <p className="text-sm text-slate-500">Upload an asset zip to start the quality check.</p>
      <Button size="sm" onClick={() => inputRef.current?.click()} disabled={isUploading} className="mt-3">
        {isUploading ? 'Uploading…' : 'Select .zip file'}
      </Button>
      {isUploading ? (
        <p className="mt-2 text-xs text-slate-400">Uploading — this can take a while for large files.</p>
      ) : null}
    </div>
  )
}

const inputCls =
  'w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none'

const PublishForm = ({
  listing,
  onSubmit,
  onCancel,
  isPending,
}: {
  listing: MyListing
  onSubmit: (values: PublishInput) => void
  onCancel: () => void
  isPending: boolean
}) => {
  const [title, setTitle] = useState(listing.title ?? '')
  const [description, setDescription] = useState(listing.description ?? '')
  const [license, setLicense] = useState(listing.license ?? '')

  const valid = !!title.trim() && !!license.trim()

  return (
    <form
      className="mt-4 grid gap-3 rounded-md bg-slate-50 p-4"
      onSubmit={e => {
        e.preventDefault()
        if (!valid) return
        onSubmit({ title: title.trim(), description: description.trim() || undefined, license: license.trim() })
      }}
    >
      <p className="text-sm font-medium text-gray-900">Publish to the ENVITED-X data catalog</p>
      <label className="text-sm">
        <span className="mb-1 block text-slate-600">Title</span>
        <Input value={title} onChange={e => setTitle(e.target.value)} required />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-slate-600">Description (optional)</span>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className={inputCls} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-slate-600">License</span>
        <textarea value={license} onChange={e => setLicense(e.target.value)} rows={4} className={inputCls} required />
        <span className="mt-1 block text-xs text-slate-400">
          Free text — a licence identifier (e.g. CC-BY-4.0) or your full terms. Shown publicly with the listing.
        </span>
      </label>
      <p className="text-xs text-slate-400">You may be asked to confirm your sign-in with SimpulseID first.</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!valid || isPending}>
          {isPending ? 'Publishing…' : 'Publish'}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

const ListingRow = ({ listing, isAdmin }: { listing: MyListing; isAdmin: boolean }) => {
  const qc = useQueryClient()
  const [showPublishForm, setShowPublishForm] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const action = useListingAction()

  const recheck = useMutation({
    mutationFn: () => api.post(`/v1/listings/${listing.id}/recheck`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MY_LISTINGS_KEY })
      toast.success('Quality check restarted')
    },
    onError: err => toast.error(errMsg(err, 'Recheck failed')),
  })

  const errorCount = listing.validationResult?.errors.length ?? 0
  const canPublish = PUBLISHABLE_STATUSES.includes(listing.status)

  return (
    <li className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className={listing.title ? 'font-medium' : 'font-mono text-sm text-slate-600'}>
          {listing.title ?? listing.id}
        </span>
        <StatusBadge status={listing.status} />
        <span className="text-xs text-slate-400">
          {listing.status === 'published' && listing.publishedAt
            ? `published ${formatDate(listing.publishedAt)}`
            : `uploaded ${formatDate(listing.createdAt)}`}
        </span>
        {listing.status === 'published' ? (
          <Link
            to="/assets/$id"
            params={{ id: listing.id }}
            className="text-xs font-medium text-brand-700 hover:underline"
          >
            View in catalog →
          </Link>
        ) : null}
        {isAdmin ? (
          <span className="ml-auto flex gap-2">
            {RECHECKABLE_STATUSES.includes(listing.status) ? (
              <Button variant="secondary" size="sm" onClick={() => recheck.mutate()} disabled={recheck.isPending}>
                {recheck.isPending ? 'Rechecking…' : 'Recheck'}
              </Button>
            ) : null}
            {canPublish ? (
              <Button size="sm" onClick={() => setShowPublishForm(v => !v)}>
                {listing.status === 'unpublished' ? 'Publish again' : 'Publish'}
              </Button>
            ) : null}
            {listing.status === 'published' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (
                    window.confirm(
                      'Unpublish this listing? It disappears from the public catalog until you publish it again.',
                    )
                  ) {
                    action.mutate({ listingId: listing.id, action: 'unpublish' })
                  }
                }}
                disabled={action.isPending}
              >
                {action.isPending ? 'Unpublishing…' : 'Unpublish'}
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>

      {PENDING_STATUSES.includes(listing.status) ? (
        <p className="mt-2 text-xs text-slate-400">Quality check in progress — this list refreshes automatically.</p>
      ) : null}

      {listing.status === 'rejected' && listing.validationResult ? (
        <div className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
          <button onClick={() => setShowErrors(v => !v)} className="font-medium underline-offset-2 hover:underline">
            {listing.validationResult.error}
            {errorCount > 0 ? ` (${errorCount} error${errorCount === 1 ? '' : 's'}) ${showErrors ? '▲' : '▼'}` : ''}
          </button>
          {showErrors && errorCount > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {listing.validationResult.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {isAdmin && showPublishForm && canPublish ? (
        <PublishForm
          listing={listing}
          onSubmit={form =>
            action.mutate(
              { listingId: listing.id, action: 'publish', form },
              { onSuccess: () => setShowPublishForm(false) },
            )
          }
          onCancel={() => setShowPublishForm(false)}
          isPending={action.isPending}
        />
      ) : null}
    </li>
  )
}

/** Replays a publish/unpublish parked before the reauth redirect, then strips `?resume=1`. */
const useResumePendingAction = (resume: boolean) => {
  const navigate = useNavigate()
  const { mutate } = useListingAction()
  const handled = useRef(false)

  useEffect(() => {
    if (!resume || handled.current) return
    handled.current = true
    const pending = takePendingAction()
    void navigate({ to: '/dashboard/assets', search: {}, replace: true })
    if (!pending) return
    toast.info(pending.action === 'publish' ? 'Signed in again — publishing…' : 'Signed in again — unpublishing…')
    mutate({ ...pending, isResume: true })
  }, [resume, navigate, mutate])
}

const MyListings = () => {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const { resume } = Route.useSearch()
  const isAdmin = profile?.serviceRole === 'admin'

  useResumePendingAction(!!resume)

  const { data, isLoading, error } = useQuery({
    queryKey: MY_LISTINGS_KEY,
    queryFn: () => api.get<MyListing[]>('/v1/listings/mine'),
    // Poll while the quality check is in flight.
    refetchInterval: query => (query.state.data?.some(l => PENDING_STATUSES.includes(l.status)) ? 5000 : false),
  })

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.postForm<{ id: string; status: ListingStatus }>('/v1/listings', form)
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: MY_LISTINGS_KEY })
      toast.success('Upload received — quality check started')
    },
    onError: err => toast.error(errMsg(err, 'Upload failed')),
  })

  return (
    <div>
      <div className="mb-6 flex justify-between border-b pb-6">
        <h1 className="text-2xl font-semibold text-gray-900">Listings</h1>
      </div>
      {isAdmin ? (
        <UploadZone onUpload={file => upload.mutate(file)} isUploading={upload.isPending} />
      ) : (
        <p className="mb-6 text-sm text-slate-500">Only organisation admins can publish.</p>
      )}
      {isLoading ? <p className="text-slate-500">Loading…</p> : null}
      {error ? <p className="text-red-600">Could not load listings.</p> : null}
      {data && data.length === 0 ? <p className="text-slate-500">No listings yet.</p> : null}
      {data && data.length > 0 ? (
        <ul className="space-y-3">
          {data.map(l => (
            <ListingRow key={l.id} listing={l} isAdmin={isAdmin} />
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export const Route = createFileRoute('/dashboard/assets')({
  component: MyListings,
  // `?resume=1`: return leg of the reauth round trip (see useResumePendingAction).
  validateSearch: (search: Record<string, unknown>): { resume?: boolean } =>
    search.resume === 1 || search.resume === '1' || search.resume === true ? { resume: true } : {},
})
