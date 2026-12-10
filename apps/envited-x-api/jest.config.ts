export default {
  displayName: 'envited-x-api',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' } } }],
  },
  // workspace libs resolve to src/ (same condition as tsx/esbuild)
  testEnvironmentOptions: { customExportConditions: ['@envited-x-data-space/source', 'node', 'require', 'default'] },
  // rdf stack (@zazuko/@rdfjs & friends) + jose/openid-client are ESM-only → transform to CJS for jest
  transformIgnorePatterns: [
    'node_modules/(?!(@zazuko|@rdfjs|@vocabulary|@bergos|rdf-validate-shacl|rdf-validate-datatype|stream-chunks|clownface|@tpluscode|nodeify-fetch|duplex-to|get-stream|@sec-ant|is-stream|onetime|mimic-fn|readable-stream|readable-web-to-node-stream|jose|openid-client|oauth4webapi)/)',
  ],
  moduleFileExtensions: ['ts', 'js', 'mjs', 'cjs', 'json', 'html'],
  // *.int.test.ts need Postgres/S3/Fuseki → jest.integration.config.ts (`test:integration`)
  testPathIgnorePatterns: ['/node_modules/', '\\.int\\.test\\.ts$'],
  coverageDirectory: '../../coverage/apps/envited-x-api',
}
