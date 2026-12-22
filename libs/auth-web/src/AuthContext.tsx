import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

const API_URL = import.meta.env.VITE_API_URL ?? '/api'

/** The person's ENVITED-X role, granted by their organisation. */
export type ServiceRole = 'admin' | 'member'

export interface MinimalProfile {
  /** urn:uuid user id */
  id: string
  /** Organisation did:web */
  orgId: string
  serviceRole: ServiceRole
}

type AuthState = {
  profile: MinimalProfile | null
  isAuthenticated: boolean
  isLoading: boolean
  /** Full-page redirect to the OIDC login; `returnTo` must be a relative path. */
  signIn: (returnTo?: string) => void
  signOut: () => Promise<void>
}

const AuthContext = React.createContext<AuthState | null>(null)

interface ProfileResponse {
  user: { id: string; serviceRole: ServiceRole }
  organization: { id: string }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { data, isLoading } = useQuery({
    queryKey: ['auth-profile'],
    queryFn: async (): Promise<MinimalProfile | null> => {
      const res = await fetch(`${API_URL}/profile`, { credentials: 'include' })
      if (res.status === 401) return null
      if (!res.ok) throw new Error(`profile fetch failed: ${res.status}`)
      const j = (await res.json()) as ProfileResponse
      return { id: j.user.id, orgId: j.organization.id, serviceRole: j.user.serviceRole }
    },
    retry: false,
    staleTime: 60_000,
  })

  const value = React.useMemo<AuthState>(
    () => ({
      profile: data ?? null,
      isAuthenticated: !!data,
      isLoading,
      signIn: returnTo => {
        // Guard against being wired straight to onClick (event object as arg).
        const query = typeof returnTo === 'string' ? `?returnTo=${encodeURIComponent(returnTo)}` : ''
        window.location.assign(`${API_URL}/auth/login${query}`)
      },
      signOut: async () => {
        await fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include' })
        window.location.href = '/'
      },
    }),
    [data, isLoading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthState => {
  const ctx = React.useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
