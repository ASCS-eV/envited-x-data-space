/* eslint-disable no-console */

/** jest globalSetup (integration): create the test database if missing, apply migrations. */
import { Client } from 'pg'

import { runMigrations } from '../common/database/migrations'
import { applyTestEnv } from './test-env'

export default async () => {
  const { databaseUrl, dbName } = applyTestEnv()
  const maintenance = new URL(databaseUrl)
  maintenance.pathname = '/postgres'
  const client = new Client({ connectionString: maintenance.toString() })
  await client.connect()
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
    if (!rowCount) {
      await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}"`)
      console.log(`[integration] created database ${dbName}`)
    }
  } finally {
    await client.end()
  }
  await runMigrations(databaseUrl)
}
