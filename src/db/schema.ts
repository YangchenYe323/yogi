import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("tags_name_not_blank", sql`btrim(${table.name}) <> ''`),
    check("tags_name_length", sql`char_length(${table.name}) <= 80`),
    uniqueIndex("tags_name_lower_idx").on(sql`lower(${table.name})`),
  ],
);

export const photos = pgTable(
  "photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    caption: text("caption").notNull().default(""),
    altText: text("alt_text"),
    isPublic: boolean("is_public").notNull().default(false),
    isHidden: boolean("is_hidden").notNull().default(false),
    revision: integer("revision").notNull().default(1),

    takenOn: date("taken_on", { mode: "string" }),
    locationLabel: text("location_label"),
    gpsLat: doublePrecision("gps_lat"),
    gpsLon: doublePrecision("gps_lon"),

    camera: text("camera"),
    lens: text("lens"),
    focalLengthMm: numeric("focal_length_mm", { precision: 6, scale: 1 }),
    focalLength35mm: integer("focal_length_35mm"),
    aperture: numeric("aperture", { precision: 4, scale: 1 }),
    exposureTimeSeconds: doublePrecision("exposure_time_seconds"),
    iso: integer("iso"),

    originalKey: text("original_key").notNull().unique(),
    originalFilename: text("original_filename").notNull(),
    originalBytes: bigint("original_bytes", { mode: "number" }),
    originalMime: text("original_mime"),
    originalSha256: text("original_sha256"),

    renderKey: text("render_key").notNull().unique(),
    renderMime: text("render_mime"),
    renderBytes: bigint("render_bytes", { mode: "number" }),
    renderSha256: text("render_sha256"),
    renderEngine: text("render_engine"),

    width: integer("width"),
    height: integer("height"),
    dominantColor: text("dominant_color"),
    lqip: text("lqip"),
    derivatives: jsonb("derivatives")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    pipelineVersion: integer("pipeline_version").notNull().default(1),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("photos_slug_format", sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check("photos_title_not_blank", sql`btrim(${table.title}) <> ''`),
    check("photos_derivatives_object", sql`jsonb_typeof(${table.derivatives}) = 'object'`),
    check("photos_gps_pair", sql`(${table.gpsLat} is null) = (${table.gpsLon} is null)`),
    check(
      "photos_gps_range",
      sql`${table.gpsLat} is null or (${table.gpsLat} between -90 and 90 and ${table.gpsLon} between -180 and 180)`,
    ),
    check("photos_iso_positive", sql`${table.iso} is null or ${table.iso} > 0`),
    index("photos_public_timeline_idx")
      .on(table.takenOn.desc().nullsLast(), table.createdAt.desc())
      .where(sql`is_public and not is_hidden`),
    index("photos_camera_idx").on(table.camera).where(sql`camera is not null`),
    index("photos_lens_idx").on(table.lens).where(sql`lens is not null`),
  ],
);

export const photoJobs = pgTable(
  "photo_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    photoId: uuid("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    photoRevision: integer("photo_revision").notNull(),
    status: text("status").notNull().default("queued"),
    resources: text("resources")
      .array()
      .notNull()
      .default(sql`ARRAY['metadata','variants','social']::text[]`),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "photo_jobs_status_valid",
      sql`${table.status} in ('queued', 'processing', 'partial', 'completed', 'failed', 'cancelled')`,
    ),
    check(
      "photo_jobs_known_resources",
      sql`${table.resources} <@ array['metadata','variants','social']::text[]`,
    ),
    check(
      "photo_jobs_active_resources_nonempty",
      sql`${table.status} in ('completed','failed','cancelled') or cardinality(${table.resources}) > 0`,
    ),
    check(
      "photo_jobs_attempts_nonnegative",
      sql`${table.attempts} >= 0 and ${table.maxAttempts} > 0`,
    ),
    uniqueIndex("photo_jobs_one_active_per_photo")
      .on(table.photoId)
      .where(sql`status in ('queued', 'processing', 'partial')`),
    index("photo_jobs_claim_idx")
      .on(table.status, table.availableAt, table.createdAt)
      .where(sql`status in ('queued', 'partial')`),
    index("photo_jobs_processing_idx")
      .on(table.startedAt)
      .where(sql`status = 'processing'`),
  ],
);

export const photoTags = pgTable(
  "photo_tags",
  {
    photoId: uuid("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.photoId, table.tagId] }),
    index("photo_tags_tag_id_idx").on(table.tagId),
  ],
);

export type PhotoRow = typeof photos.$inferSelect;
export type NewPhoto = typeof photos.$inferInsert;
export type PhotoJobRow = typeof photoJobs.$inferSelect;
export type TagRow = typeof tags.$inferSelect;
