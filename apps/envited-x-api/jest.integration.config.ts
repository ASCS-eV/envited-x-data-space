/**
 * Integration tests (`nx run envited-x-api:test:integration`): real app against Postgres
 * (envited_x_test), S3 (dev Garage) and Fuseki, with an in-process fake OIDC issuer.
 * Infra: `nx run dev-infra:up` + Postgres from DATABASE_URL / TEST_DATABASE_URL.
 *
 * Self-contained on purpose (jest loads TS configs via ts-node or native type stripping
 * depending on the Node version — importing jest.config.ts breaks one of them).
 * Keep transform / export conditions / transformIgnorePatterns in sync with jest.config.ts.
 */
export default {
  displayName: 'envited-x-api:integration',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' } } }],
  },
  testEnvironmentOptions: { customExportConditions: ['@envited-x-data-space/source', 'node', 'require', 'default'] },
  transformIgnorePatterns: [
    'node_modules/(?!(@zazuko|@rdfjs|@vocabulary|@bergos|rdf-validate-shacl|rdf-validate-datatype|stream-chunks|clownface|@tpluscode|nodeify-fetch|duplex-to|get-stream|@sec-ant|is-stream|onetime|mimic-fn|readable-stream|readable-web-to-node-stream|jose|openid-client|oauth4webapi)/)',
  ],
  moduleFileExtensions: ['ts', 'js', 'mjs', 'cjs', 'json', 'html'],
  testMatch: ['<rootDir>/src/**/*.int.test.ts'],
  globalSetup: '<rootDir>/src/test/global-setup.ts',
  setupFiles: ['<rootDir>/src/test/setup-env.ts'],
  coverageDirectory: '../../coverage/apps/envited-x-api-integration',
}
