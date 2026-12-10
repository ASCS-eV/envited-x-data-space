import { AuthProvider, useAuth } from '@envited-x-data-space/auth-web'
import type { QueryClient } from '@tanstack/react-query'
import { Link, Outlet, createRootRouteWithContext } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'

import { NavBar } from '../components/NavBar'

export interface RouterContext {
  queryClient: QueryClient
}

const RootLayoutInner = () => {
  const { isAuthenticated, signIn, signOut } = useAuth()
  return (
    <div className="flex min-h-full flex-col">
      <NavBar isAuthenticated={isAuthenticated} onSignIn={() => signIn()} onSignOut={() => void signOut()} />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 text-xs text-slate-400">
          <span>ENVITED-X data space</span>
          <Link to="/terms-of-service" className="hover:text-slate-600">
            Terms of service
          </Link>
        </div>
      </footer>
    </div>
  )
}

const RootLayout = () => (
  <AuthProvider>
    <RootLayoutInner />
    {import.meta.env.DEV ? <TanStackRouterDevtools /> : null}
  </AuthProvider>
)

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
})
