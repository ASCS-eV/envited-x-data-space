import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool } from 'pg'

/** Bundle (dist/migrate.mjs): dist/drizzle, copied by build.mjs. Source: apps/envited-x-api/drizzle. */
export const migrationsFolder = () => {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [path.join(here, 'drizzle'), path.resolve(here, '../../../drizzle'), path.resolve('drizzle')]
  return (
    candidates.find(dir => existsSync(path.join(dir, 'meta', '_journal.json'))) ?? candidates[candidates.length - 1]
  )
}

export const runMigrations = async (databaseUrl: string) => {
  const pool = new Pool({ connectionString: databaseUrl })
  try {
    await migrate(drizzle(pool), { migrationsFolder: migrationsFolder() })
  } finally {
    await pool.end()
  }
}
