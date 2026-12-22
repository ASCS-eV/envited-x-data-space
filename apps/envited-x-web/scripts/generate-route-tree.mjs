// Writes src/routeTree.gen.ts (gitignored) without a vite run, so `tsc` works on a clean checkout (CI).
// Uses the same generator the vite plugin (@tanstack/router-plugin) depends on, with the same defaults.
import { Generator, getConfig } from '@tanstack/router-generator'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const config = getConfig({ target: 'react', autoCodeSplitting: true }, root)
await new Generator({ config, root }).run()
