import { createHash } from 'node:crypto'
import {
  append,
  concat,
  find,
  flip,
  is,
  isNil,
  join,
  keys,
  map,
  omit,
  path,
  pathEq,
  pathOr,
  pickAll,
  pipe,
  reduce,
  reject,
  replace,
  startsWith,
  values,
} from 'ramda'

import {
  ERRORS,
  MANIFEST_ARTIFACTS,
  MANIFEST_CATEGORY_ID,
  MANIFEST_LICENSE_DATA,
  MANIFEST_LINK_ACCESS_ROLE,
  MANIFEST_LINK_FILE_PATH,
  MANIFEST_LINK_MIME_TYPE,
  MANIFEST_REFERENCE,
} from './constants'
import { IGNORED_SCHEMAS, SCHEMA } from './schemas'
import { AccessRole, Manifest, ManifestCategoryId, ManifestLink } from './types'

export const sha256Hex = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex')

export const getDomainMetadataPath = (manifest: Manifest) =>
  pipe(
    pathOr([], MANIFEST_ARTIFACTS),
    find(pathEq(ManifestCategoryId.envitedXIsMetadata, MANIFEST_CATEGORY_ID)),
    pathOr('', MANIFEST_LINK_FILE_PATH),
    replace('./', ''),
  )(manifest)

export const getAllManifestLinks = (manifest: Manifest) =>
  pipe(
    map((dataPath: string[]) => path(dataPath)(manifest)) as (paths: string[][]) => (ManifestLink | ManifestLink[])[],
    reduce(
      (acc: ManifestLink[], links: ManifestLink[] | ManifestLink) =>
        is(Array)(links) ? concat(acc, links) : append(links, acc),
      [],
    ),
  )([MANIFEST_REFERENCE, MANIFEST_LICENSE_DATA, MANIFEST_ARTIFACTS]) as ManifestLink[]

export const formatManifestLinkPath = replace('./', '')

export const isRemoteUrl = startsWith('https://')

export const getPathsFromManifestLinks = (links: ManifestLink[]) =>
  pipe(
    map((link: ManifestLink) => {
      const category = path(MANIFEST_CATEGORY_ID)(link) as ManifestCategoryId
      const filePath = pathOr('', MANIFEST_LINK_FILE_PATH)(link)
      if (isRemoteUrl(filePath)) {
        return null
      }
      return {
        path: formatManifestLinkPath(filePath),
        category,
        mimeType: pathOr('', MANIFEST_LINK_MIME_TYPE)(link),
      }
    }),
    reject(isNil),
  )(links) as { path: string; category: ManifestCategoryId; mimeType: string }[]

const PUBLIC_ACCESS_ROLES: string[] = [AccessRole.envitedXIsPublic, AccessRole.manifestIsPublic]

export interface PublicArtifact {
  path: string
  mimeType: string
  category: ManifestCategoryId
}

/** In-archive artifacts the manifest marks world-readable (accessRole isPublic). */
export const getPublicArtifacts = (manifest: Manifest): PublicArtifact[] =>
  pipe(
    getAllManifestLinks,
    map((link: ManifestLink) => {
      const role = path(MANIFEST_LINK_ACCESS_ROLE)(link) as string | undefined
      const filePath = pathOr('', MANIFEST_LINK_FILE_PATH)(link)
      if (!role || !PUBLIC_ACCESS_ROLES.includes(role) || isRemoteUrl(filePath) || !filePath) return null
      return {
        path: formatManifestLinkPath(filePath),
        mimeType: pathOr('application/octet-stream', MANIFEST_LINK_MIME_TYPE)(link),
        category: path(MANIFEST_CATEGORY_ID)(link) as ManifestCategoryId,
      }
    }),
    reject(isNil),
  )(manifest) as PublicArtifact[]

export const getAllManifestLinksAndFormatPaths = (manifest: Manifest) =>
  pipe(
    getAllManifestLinks,
    getPathsFromManifestLinks,
    map(({ path }: { path: string }) => path),
  )(manifest)

export const getDomainMetadataSchemas: (context: Record<string, unknown>) => string[] = pipe(
  omit(IGNORED_SCHEMAS),
  keys as (context: Record<string, unknown>) => string[],
  flip(pickAll)(SCHEMA) as (contextKeys: string[]) => Record<string, string | undefined>,
  values,
  reject(isNil),
) as (context: Record<string, unknown>) => string[]

export const formatFilesErrorMessage = (errors: { error: string }[]) =>
  pipe(
    map(({ error }: { error: string }) => error),
    join(', '),
    (x: string) => `${ERRORS.FILES_NOT_FOUND} - ${x}`,
  )(errors)
