import { createFileRoute, redirect } from '@tanstack/react-router'

/** App shell has no landing page — the marketplace IS the product. */
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: '/assets' })
  },
})
