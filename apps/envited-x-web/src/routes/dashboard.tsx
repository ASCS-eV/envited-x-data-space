import { useAuth } from '@envited-x-data-space/auth-web'
import { Navigate, Outlet, createFileRoute } from '@tanstack/react-router'

import { useProfile } from '../common/api/queries'
import { DashboardSidebar } from '../components/DashboardSidebar'

const DashboardLayout = () => {
  const { profile, isAuthenticated, isLoading, signOut } = useAuth()
  const { data: fullProfile } = useProfile({ enabled: isAuthenticated })

  // Session cookie is httpOnly, so auth can only be checked via the profile
  // query — never document.cookie
  if (isLoading) return <p className="px-6 py-8 text-slate-500">Loading…</p>
  if (!isAuthenticated || !profile) return <Navigate to="/onboarding" />

  return (
    <div className="mx-auto flex max-w-7xl gap-8 px-6 py-8">
      <DashboardSidebar
        orgName={fullProfile?.organization.name ?? null}
        serviceRole={profile.serviceRole}
        onSignOut={() => void signOut()}
      />
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}

export const Route = createFileRoute('/dashboard')({
  component: DashboardLayout,
})
