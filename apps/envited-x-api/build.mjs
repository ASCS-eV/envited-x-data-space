/* eslint-disable no-console */

/**
 * Production bundle → dist/ (self-contained, runs with plain `node`, no node_modules):
 *   main.mjs      API server
 *   migrate.mjs   drizzle migration runner (one-shot)
 *   resync.mjs    rebuild Fuseki from Postgres (one-shot repair: `node dist/resync.mjs`)
 *   schemas/      SHACL shapes (read at runtime relative to the bundle)
 *   drizzle/      SQL migrations
 */
import { build } from 'esbuild'
import { cpSync, rmSync } from 'node:fs'

const outdir = 'dist'
rmSync(outdir, { recursive: true, force: true })

await build({
  entryPoints: {
    main: 'src/main.ts',
    migrate: 'src/common/database/migrate.ts',
    resync: 'src/modules/fuseki/resync.ts',
  },
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // workspace libs resolve to src/ (same condition as tsx / jest)
  conditions: ['@envited-x-data-space/source'],
  // bundled CJS deps call require() for node builtins — ESM has none, provide one
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'info',
})

cpSync('src/modules/asset-validation/schemas/shacl', `${outdir}/schemas/shacl`, { recursive: true })
cpSync('drizzle', `${outdir}/drizzle`, { recursive: true })
console.log(`copied SHACL shapes + migrations → ${outdir}/`)
