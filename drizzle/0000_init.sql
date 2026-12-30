CREATE TABLE "photo_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"photo_id" uuid NOT NULL,
	"photo_revision" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"resources" text[] DEFAULT ARRAY['metadata','variants','social']::text[] NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photo_jobs_status_valid" CHECK ("photo_jobs"."status" in ('queued', 'processing', 'partial', 'completed', 'failed', 'cancelled')),
	CONSTRAINT "photo_jobs_known_resources" CHECK ("photo_jobs"."resources" <@ array['metadata','variants','social']::text[]),
	CONSTRAINT "photo_jobs_active_resources_nonempty" CHECK ("photo_jobs"."status" in ('completed','failed','cancelled') or cardinality("photo_jobs"."resources") > 0),
	CONSTRAINT "photo_jobs_attempts_nonnegative" CHECK ("photo_jobs"."attempts" >= 0 and "photo_jobs"."max_attempts" > 0)
);
--> statement-breakpoint
CREATE TABLE "photo_tags" (
	"photo_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "photo_tags_photo_id_tag_id_pk" PRIMARY KEY("photo_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"alt_text" text,
	"is_public" boolean DEFAULT false NOT NULL,
	"is_hidden" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"taken_on" date,
	"location_label" text,
	"gps_lat" double precision,
	"gps_lon" double precision,
	"camera" text,
	"lens" text,
	"focal_length_mm" numeric(6, 1),
	"focal_length_35mm" integer,
	"aperture" numeric(4, 1),
	"exposure_time_seconds" double precision,
	"iso" integer,
	"original_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"original_bytes" bigint,
	"original_mime" text,
	"original_sha256" text,
	"render_key" text NOT NULL,
	"render_mime" text,
	"render_bytes" bigint,
	"render_sha256" text,
	"render_engine" text,
	"width" integer,
	"height" integer,
	"dominant_color" text,
	"lqip" text,
	"derivatives" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pipeline_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photos_slug_unique" UNIQUE("slug"),
	CONSTRAINT "photos_original_key_unique" UNIQUE("original_key"),
	CONSTRAINT "photos_render_key_unique" UNIQUE("render_key"),
	CONSTRAINT "photos_slug_format" CHECK ("photos"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "photos_title_not_blank" CHECK (btrim("photos"."title") <> ''),
	CONSTRAINT "photos_derivatives_object" CHECK (jsonb_typeof("photos"."derivatives") = 'object'),
	CONSTRAINT "photos_gps_pair" CHECK (("photos"."gps_lat" is null) = ("photos"."gps_lon" is null)),
	CONSTRAINT "photos_gps_range" CHECK ("photos"."gps_lat" is null or ("photos"."gps_lat" between -90 and 90 and "photos"."gps_lon" between -180 and 180)),
	CONSTRAINT "photos_iso_positive" CHECK ("photos"."iso" is null or "photos"."iso" > 0)
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_name_not_blank" CHECK (btrim("tags"."name") <> ''),
	CONSTRAINT "tags_name_length" CHECK (char_length("tags"."name") <= 80)
);
--> statement-breakpoint
ALTER TABLE "photo_jobs" ADD CONSTRAINT "photo_jobs_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_tags" ADD CONSTRAINT "photo_tags_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_tags" ADD CONSTRAINT "photo_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "photo_jobs_one_active_per_photo" ON "photo_jobs" USING btree ("photo_id") WHERE status in ('queued', 'processing', 'partial');--> statement-breakpoint
CREATE INDEX "photo_jobs_claim_idx" ON "photo_jobs" USING btree ("status","available_at","created_at") WHERE status in ('queued', 'partial');--> statement-breakpoint
CREATE INDEX "photo_jobs_processing_idx" ON "photo_jobs" USING btree ("started_at") WHERE status = 'processing';--> statement-breakpoint
CREATE INDEX "photo_tags_tag_id_idx" ON "photo_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "photos_public_timeline_idx" ON "photos" USING btree ("taken_on" DESC NULLS LAST,"created_at" DESC NULLS LAST) WHERE is_public and not is_hidden;--> statement-breakpoint
CREATE INDEX "photos_camera_idx" ON "photos" USING btree ("camera") WHERE camera is not null;--> statement-breakpoint
CREATE INDEX "photos_lens_idx" ON "photos" USING btree ("lens") WHERE lens is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "tags_name_lower_idx" ON "tags" USING btree (lower("name"));