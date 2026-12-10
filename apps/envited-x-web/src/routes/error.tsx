import { createFileRoute } from '@tanstack/react-router'

const ErrorPage = () => (
  <section className="mx-auto max-w-3xl px-6 py-16">
    <h1 className="text-3xl font-semibold">Something went wrong</h1>
    <p className="mt-4 text-slate-600">Please try again. If the issue persists, contact support.</p>
  </section>
)

export const Route = createFileRoute('/error')({
  component: ErrorPage,
})
