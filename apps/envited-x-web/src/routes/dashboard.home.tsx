import { createFileRoute } from '@tanstack/react-router'

import { useProfile } from '../common/api/queries'

const DashboardHome = () => {
  const { data, isLoading, error } = useProfile()

  if (isLoading) return <p className="text-slate-500">Loading…</p>
  if (error || !data) return <p className="text-red-600">Could not load profile.</p>

  return (
    <div>
      <h1 className="text-2xl font-semibold">Welcome, {data.user.name || data.user.email}</h1>
      <p className="mt-2 text-slate-600">
        Signed in as {data.user.serviceRole === 'admin' ? 'admin' : 'member'} for{' '}
        <span className="font-medium text-slate-900">{data.organization.name}</span>
      </p>
    </div>
  )
}

export const Route = createFileRoute('/dashboard/home')({
  component: DashboardHome,
})
