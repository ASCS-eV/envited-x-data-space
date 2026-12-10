import { useQuery } from '@tanstack/react-query'

import { api } from './client'
import type { Profile } from './types'

export const PROFILE_QUERY_KEY = ['profile'] as const

/** Full session profile (user + organisation). */
export const useProfile = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: PROFILE_QUERY_KEY,
    queryFn: () => api.get<Profile>('/profile'),
    enabled,
  })
