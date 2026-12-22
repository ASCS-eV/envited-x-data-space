import { Button, Input } from '@envited-x-data-space/design-system'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'

import { api } from '../common/api/client'
import { PROFILE_QUERY_KEY, useProfile } from '../common/api/queries'
import type { Organization } from '../common/api/types'
import { ProfileSummary } from '../components/ProfileSummary'

const OrganizationContactForm = ({ organization }: { organization: Organization }) => {
  const qc = useQueryClient()
  const [contactEmail, setContactEmail] = useState(organization.contactEmail ?? '')
  const [website, setWebsite] = useState(organization.website ?? '')

  const save = useMutation({
    mutationFn: (body: { contactEmail: string | null; website: string | null }) =>
      api.patch<Organization>('/profile/organization', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PROFILE_QUERY_KEY })
      // Seller contact info is embedded in public listings.
      void qc.invalidateQueries({ queryKey: ['listings'] })
      void qc.invalidateQueries({ queryKey: ['listing'] })
      toast.success('Organisation profile updated')
    },
    onError: err => toast.error(err instanceof Error ? err.message : 'Update failed'),
  })

  const email = contactEmail.trim()
  const site = website.trim()
  const unchanged = email === (organization.contactEmail ?? '') && site === (organization.website ?? '')

  return (
    <form
      className="grid max-w-md gap-4"
      onSubmit={e => {
        e.preventDefault()
        save.mutate({ contactEmail: email || null, website: site || null })
      }}
    >
      <label className="text-sm">
        <span className="mb-1 block text-slate-600">Contact email</span>
        <Input
          type="email"
          value={contactEmail}
          onChange={e => setContactEmail(e.target.value)}
          placeholder="contact@your-organisation.example"
        />
        <span className="mt-1 block text-xs text-slate-400">
          Behind the &ldquo;Contact provider&rdquo; button on your public listings. Leave empty to hide the button.
        </span>
      </label>
      <label className="text-sm">
        <span className="mb-1 block text-slate-600">Website</span>
        <Input
          type="url"
          value={website}
          onChange={e => setWebsite(e.target.value)}
          placeholder="https://your-organisation.example"
        />
      </label>
      <div>
        <Button type="submit" size="sm" disabled={save.isPending || unchanged}>
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )
}

const ProfilePage = () => {
  const { data, isLoading, error } = useProfile()

  if (isLoading) return <p className="text-slate-500">Loading…</p>
  if (error || !data) return <p className="text-red-600">Could not load profile.</p>

  return (
    <div>
      <div className="mb-6 flex justify-between border-b pb-6">
        <h1 className="text-2xl font-semibold text-gray-900">Profile</h1>
      </div>
      <ProfileSummary profile={data} />
      {data.user.serviceRole === 'admin' ? (
        <section className="mt-8 space-y-2 border-t pt-6">
          <h2 className="text-lg font-medium">Public contact details</h2>
          <p className="text-sm text-slate-500">
            Shown on your organisation&apos;s public listings so interested parties can reach you.
          </p>
          <OrganizationContactForm
            key={`${data.organization.contactEmail ?? ''}|${data.organization.website ?? ''}`}
            organization={data.organization}
          />
        </section>
      ) : null}
    </div>
  )
}

export const Route = createFileRoute('/dashboard/profile')({
  component: ProfilePage,
})
