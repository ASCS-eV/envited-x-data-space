import { Button } from '@envited-x-data-space/design-system'
import { Link } from '@tanstack/react-router'

interface NavBarProps {
  isAuthenticated: boolean
  onSignIn: () => void
  onSignOut: () => void
}

export const NavBar = ({ isAuthenticated, onSignIn, onSignOut }: NavBarProps) => (
  <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
    <nav className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
      <div className="flex items-center gap-8">
        <Link to="/assets" className="flex items-baseline gap-1.5 text-lg font-semibold tracking-tight">
          ENVITED<span className="text-brand-500">-X</span>
        </Link>
        <div className="flex items-center gap-5 text-sm text-slate-600">
          <Link to="/assets" className="hover:text-slate-900" activeProps={{ className: 'font-medium text-slate-900' }}>
            Browse assets
          </Link>
          {isAuthenticated ? (
            <Link
              to="/dashboard/home"
              className="hover:text-slate-900"
              activeProps={{ className: 'font-medium text-slate-900' }}
            >
              Dashboard
            </Link>
          ) : null}
        </div>
      </div>
      {isAuthenticated ? (
        <Button variant="ghost" size="sm" onClick={() => onSignOut()} className="text-slate-600">
          Sign out
        </Button>
      ) : (
        <Button size="sm" onClick={() => onSignIn()}>
          Sign in
        </Button>
      )}
    </nav>
  </header>
)
