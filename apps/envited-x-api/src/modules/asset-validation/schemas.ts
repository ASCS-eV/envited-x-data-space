import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// import.meta.url works under tsx and the ESM bundle; @swc/jest polyfills it for CJS tests.
// Source: <this dir>/schemas/shacl. Bundle (dist/main.mjs): build.mjs copies them to dist/schemas/shacl.
const SHAPES_DIR_CANDIDATES = [
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'schemas', 'shacl'),
  path.resolve('dist', 'schemas', 'shacl'),
]
const SHAPES_DIR = SHAPES_DIR_CANDIDATES.find(dir => existsSync(dir)) ?? SHAPES_DIR_CANDIDATES[0]

const load = (filename: string) => readFileSync(path.join(SHAPES_DIR, filename), 'utf-8')

/** SHACL shape sources keyed by JSON-LD @context prefix. */
export const SCHEMA: Record<string, string> = {
  'automotive-simulator': load('automotive-simulator_shacl.ttl'),
  'environment-model': load('environment-model_shacl.ttl'),
  'envited-x': load('envited-x_shacl.ttl'),
  'general': load('general_shacl.ttl'),
  'georeference': load('georeference_shacl.ttl'),
  'gx': load('gx_shacl.ttl'),
  'hdmap': load('hdmap_shacl.ttl'),
  'leakage-test': load('leakage-test_shacl.ttl'),
  'manifest': load('manifest_shacl.ttl'),
  'ositrace': load('ositrace_shacl.ttl'),
  'scenario': load('scenario_shacl.ttl'),
  'service': load('service_shacl.ttl'),
  'simulated-sensor': load('simulated-sensor_shacl.ttl'),
  'simulation-model': load('simulation-model_shacl.ttl'),
  'surface-model': load('surface-model_shacl.ttl'),
  'survey': load('survey_ontology.ttl'),
  'vv-report': load('vv-report_shacl.ttl'),
}

/** @context prefixes without validatable shapes. */
export const IGNORED_SCHEMAS = ['openlabel', 'rdf', 'sh', 'skos', 'xsd']


/**
 * The class that must type a domain-metadata root, per domain vocabulary. Deriving it from every
 * sh:targetClass would let a leaf class with only optional properties (e.g. scenario:Quantity) stand in
 * for the whole document. Vocabularies without an entry (georeference, survey) only type nested nodes.
 */
export const DOMAIN_ROOT_CLASS: Record<string, string> = {
  'automotive-simulator': 'AutomotiveSimulator',
  'environment-model': 'EnvironmentModel',
  'hdmap': 'HdMap',
  'leakage-test': 'LeakageTest',
  'ositrace': 'OSITrace',
  'scenario': 'Scenario',
  'service': 'Service',
  'simulated-sensor': 'SimulatedSensor',
  'simulation-model': 'SimulationModel',
  'surface-model': 'SurfaceModel',
  'vv-report': 'VvReport',
}
