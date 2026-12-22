/* eslint-disable no-console */
import { serve } from '@hono/node-server'

import app from './app'
import { config } from './common/config'
import { pool } from './common/database'
import { describeFuseki } from './modules/fuseki'
import { purgeStaleSpools } from './modules/listings/local-zip'
import { drainValidations, releaseStaleChecks } from './modules/listings/validation'

/** A check older than this cannot still be running: its process died. */
const STALE_CHECK_MS = 30 * 60 * 1000
/** Stay under compose's stop_grace_period so the pool still closes cleanly. */
const DRAIN_TIMEOUT_MS = 25 * 1000

console.log(describeFuseki())

await purgeStaleSpools()
const released = await releaseStaleChecks(STALE_CHECK_MS)
if (released) console.warn(`[listings] released ${released} stale check(s) back to 'uploaded'`)

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, info => {
  console.log(`envited-x-api listening on http://${info.address}:${info.port}`)
})

let shuttingDown = false
const shutdown = async (signal: string) => {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[shutdown] ${signal}: closing server, draining validations`)
  server.close()
  const drained = await drainValidations(DRAIN_TIMEOUT_MS)
  if (!drained) console.warn('[shutdown] validations still running; the next boot releases them')
  await pool.end()
  process.exit(0)
}

process.on('SIGTERM', signal => void shutdown(signal))
process.on('SIGINT', signal => void shutdown(signal))
