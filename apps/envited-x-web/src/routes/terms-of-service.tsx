import { createFileRoute } from '@tanstack/react-router'

const Terms = () => (
  <article className="prose mx-auto max-w-3xl px-6 py-16">
    <h1>Terms of Service</h1>
    <p>Placeholder terms.</p>
  </article>
)

export const Route = createFileRoute('/terms-of-service')({
  component: Terms,
})
