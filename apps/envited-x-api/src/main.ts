import { serve } from '@hono/node-server'

import app from './app'
import { describeFuseki } from './modules/fuseki'

const port = Number(process.env.PORT ?? 8788)
const hostname = process.env.HOST ?? '0.0.0.0'

// eslint-disable-next-line no-console
console.log(describeFuseki())

serve(
  {
    fetch: app.fetch,
    port,
    hostname,
  },
  info => {
    // eslint-disable-next-line no-console
    console.log(`envited-x-api listening on http://${info.address}:${info.port}`)
  },
)
