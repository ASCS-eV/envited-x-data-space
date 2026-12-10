import { Badge } from '@envited-x-data-space/design-system'
import { Link } from '@tanstack/react-router'

import type { ServiceRole } from '../../common/api/types'

interface DashboardSidebarProps {
  orgName: string | null
  serviceRole: ServiceRole
  onSignOut: () => void
}

const linkClass = 'rounded-md px-3 py-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
const activeProps = { className: 'bg-brand-50 font-medium text-brand-800' }

export const DashboardSidebar = ({ orgName, serviceRole, onSignOut }: DashboardSidebarProps) => (
  <aside className="w-56 shrink-0">
    <div className="mb-4 px-3">
      <p className="truncate text-sm font-medium text-slate-900" title={orgName ?? undefined}>
        {orgName ?? '…'}
      </p>
      <Badge variant={serviceRole === 'admin' ? 'brand' : 'neutral'} className="mt-1">
        {serviceRole === 'admin' ? 'Admin' : 'Member'}
      </Badge>
    </div>
    <nav className="flex flex-col gap-1 text-sm">
      <p className="px-3 pb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">Dashboard</p>
      <Link to="/dashboard/home" className={linkClass} activeProps={activeProps}>
        Overview
      </Link>
      <Link to="/dashboard/assets" className={linkClass} activeProps={activeProps}>
        {serviceRole === 'admin' ? 'Manage listings' : 'Our listings'}
      </Link>
      <Link to="/dashboard/profile" className={linkClass} activeProps={activeProps}>
        {serviceRole === 'admin' ? 'Organisation profile' : 'Profile'}
      </Link>
      <button onClick={onSignOut} className="mt-6 rounded-md px-3 py-2 text-left text-slate-500 hover:bg-slate-100">
        Sign out
      </button>
    </nav>
  </aside>
)
