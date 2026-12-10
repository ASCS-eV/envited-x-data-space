import { relations } from 'drizzle-orm'
import { bigint, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

/** The organisation's chosen ENVITED-X role for the person (id_token `service_role`). */
export const SERVICE_ROLES = ['admin', 'member'] as const
export type ServiceRole = (typeof SERVICE_ROLES)[number]

/**
 * Lifecycle: upload → uploaded → checking → validated | rejected;
 * publish from validated | unpublished; unpublish from published.
 */
export const LISTING_STATUSES = ['uploaded', 'checking', 'validated', 'rejected', 'published', 'unpublished'] as const
export type ListingStatus = (typeof LISTING_STATUSES)[number]

/**
 * Organization — upserted at sign-in from the id_token `org` claim.
 * id is the org did:web. contact_email/website are admin-edited, never
 * touched by sign-in.
 */
export const organization = pgTable('organization', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  contactEmail: text('contact_email'),
  website: text('website'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

/** User — upserted at sign-in. id is the token `sub` (urn:uuid:…). */
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  serviceRole: text('service_role').$type<ServiceRole>().notNull(),
  email: text('email').notNull(),
  name: text('name'),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

/** Listing — an asset zip in the data lake plus its publication state. */
export const listing = pgTable(
  'listing',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sellerOrgId: text('seller_org_id')
      .notNull()
      .references(() => organization.id),
    title: text('title'),
    description: text('description'),
    license: text('license'),
    assetObjectKey: text('asset_object_key').notNull(),
    assetSha256: text('asset_sha256').notNull(),
    assetSizeBytes: bigint('asset_size_bytes', { mode: 'number' }),
    status: text('status').$type<ListingStatus>().notNull().default('uploaded'),
    validationRunId: uuid('validation_run_id'),
    validationResult: jsonb('validation_result'),
    extractedMetadata: jsonb('extracted_metadata'),
    metadataJson: jsonb('metadata_json'),
    publishedBy: text('published_by').references(() => user.id, { onDelete: 'set null' }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    unpublishedAt: timestamp('unpublished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  t => [
    index('listing_status_published_at_idx').on(t.status, t.publishedAt.desc()),
    index('listing_seller_org_id_idx').on(t.sellerOrgId),
  ],
)

export const organizationRelations = relations(organization, ({ many }) => ({
  users: many(user),
  listings: many(listing),
}))

export const userRelations = relations(user, ({ one }) => ({
  organization: one(organization, {
    fields: [user.organizationId],
    references: [organization.id],
  }),
}))

export const listingRelations = relations(listing, ({ one }) => ({
  sellerOrganization: one(organization, {
    fields: [listing.sellerOrgId],
    references: [organization.id],
  }),
  publisher: one(user, {
    fields: [listing.publishedBy],
    references: [user.id],
  }),
}))

export type Organization = typeof organization.$inferSelect
export type NewOrganization = typeof organization.$inferInsert
export type User = typeof user.$inferSelect
export type NewUser = typeof user.$inferInsert
export type Listing = typeof listing.$inferSelect
export type NewListing = typeof listing.$inferInsert
