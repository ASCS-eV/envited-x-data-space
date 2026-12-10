import type { Profile } from '../../common/api/types'

interface ProfileSummaryProps {
  profile: Profile
}

export const ProfileSummary = ({ profile }: ProfileSummaryProps) => {
  const { organization: org, user } = profile

  return (
    <>
      <section className="space-y-2">
        <h2 className="text-lg font-medium">Organisation</h2>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-slate-500">Name</dt>
          <dd>
            {org.name}
            <span className="ml-2 text-xs text-slate-400">from your SimpulseID organisation</span>
          </dd>
          <dt className="text-slate-500">Contact email</dt>
          <dd>{org.contactEmail ?? '—'}</dd>
          <dt className="text-slate-500">Website</dt>
          <dd>{org.website ?? '—'}</dd>
        </dl>
      </section>
      <section className="mt-8 space-y-2">
        <h2 className="text-lg font-medium">You</h2>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-slate-500">Name</dt>
          <dd>{user.name || '—'}</dd>
          <dt className="text-slate-500">Email</dt>
          <dd>{user.email}</dd>
          <dt className="text-slate-500">Role</dt>
          <dd>{user.serviceRole === 'admin' ? 'Admin' : 'Member'}</dd>
        </dl>
      </section>
    </>
  )
}
