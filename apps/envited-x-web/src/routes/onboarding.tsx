import { useAuth } from '@envited-x-data-space/auth-web'
import { Button } from '@envited-x-data-space/design-system'
import { Link, createFileRoute } from '@tanstack/react-router'

const SIMPULSEID_URL = import.meta.env.VITE_SIMPULSEID_URL ?? 'http://localhost:15202'

const ERROR_MESSAGES: Record<string, string> = {
  'no-organization':
    'Your SimpulseID is not linked to an approved organisation yet. Ask your organisation admin to invite you, or complete your organisation’s onboarding in SimpulseID, then sign in again.',
  'no-service-access': 'Your organisation has not given you access to ENVITED-X yet. Ask one of its admins.',
  'login-failed': 'Sign-in with SimpulseID could not be completed. Please try again.',
}

const GENERIC_ERROR = 'Something went wrong while signing you in. Please try again.'

const Onboarding = () => {
  const { signIn } = useAuth()
  const { error } = Route.useSearch()
  const errorMessage = error ? ERROR_MESSAGES[error] ?? GENERIC_ERROR : null

  return (
    <section className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Get started</h1>
      {errorMessage ? (
        <div role="alert" className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      ) : null}
      <p className="mt-4 text-slate-600">
        ENVITED-X uses SimpulseID for sign-in. Sign in with the SimpulseID of your organisation to publish assets to the
        catalog, manage your listings and download your own organisation&apos;s assets. Browsing the catalog needs no
        account.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Button onClick={() => signIn()}>Sign in with SimpulseID</Button>
        <Link to="/assets" className="text-sm text-brand-700 hover:underline">
          Or browse assets without an account →
        </Link>
      </div>
      <p className="mt-6 text-sm text-slate-500">
        Don&apos;t have a SimpulseID yet?{' '}
        <a href={SIMPULSEID_URL} className="font-medium text-brand-700 hover:underline">
          Get one
        </a>
      </p>
    </section>
  )
}

export const Route = createFileRoute('/onboarding')({
  validateSearch: (search: Record<string, unknown>): { error?: string } =>
    typeof search.error === 'string' ? { error: search.error } : {},
  component: Onboarding,
})
