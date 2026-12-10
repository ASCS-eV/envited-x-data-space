/* eslint-disable no-console */

/** One-shot migration runner: `nx run envited-x-api:db:migrate` (dev) or `node dist/migrate.mjs` (image). */
import { config } from '../config'
import { migrationsFolder, runMigrations } from './migrations'

console.log(`Running migrations from ${migrationsFolder()}…`)
runMigrations(config.databaseUrl)
  .then(() => console.log('Migrations applied.'))
  .catch(err => {
    console.error(err)
    process.exit(1)
  })
