import * as schema from '@envited-x-data-space/db'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import { config } from '../config'

export const pool = new Pool({ connectionString: config.databaseUrl })

export const db = drizzle(pool, { schema })

export type Db = typeof db
