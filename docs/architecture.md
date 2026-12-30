# Architecture

The public photograph gallery is dynamic. It reads Postgres on each request and
serves prebuilt images from Cloudflare R2, so a completed photo appears without
a rebuild or redeploy. The blog stays build-time content. The admin, upload API,
and processing trigger live in the same Next.js application; the heavy
processing lives in Modal.

The schema is defined in [src/db/schema.ts](../src/db/schema.ts) and managed
with Drizzle migrations under [drizzle/](../drizzle/). The Modal worker lives in
the separate [YangchenYe323/yogi-app](https://github.com/YangchenYe323/yogi-app)
repository; deployment and operations are in its README. This site repository
only holds the trigger URL and shared secret.

## Topology

| Piece | Responsibility |
| --- | --- |
| Next.js on Vercel (or any Node host) | Public `/photos` pages, build-time blog, `/admin`, presign/confirm APIs, admin edits |
| Neon Postgres | `photos` (final + publish flags), `tags` + `photo_tags`, and `photo_jobs` (queue + retry state) |
| R2 private bucket | RAF archival masters and Mac-rendered JPEG visual masters |
| R2 public bucket + CDN base | Content-addressed AVIF/WebP/OG derivatives |
| Modal worker | One function per job, an authenticated process trigger, and a per-minute sweep |

```text
Admin browser
  │ sign request (cookie auth)
  ▼
Next.js API ── presign two private PUTs ──▶ R2 private
Admin browser ── RAF + rendered JPEG ─────▶ R2 private   (bytes bypass Next.js)
Admin browser ── confirm ──▶ Next.js API
                               │ one transaction
                               ▼
                         Postgres photos + photo_jobs
                               │
                               ├─ immediate Modal trigger (fire and forget)
                               │
                               ▼
                         Modal process_job
                         ├─ ExifTool on RAF
                         ├─ Pillow on rendered JPEG
                         ├─ uploads public derivatives
                         ├─ checkpoints metadata → variants → social
                         └─ completes job + sets is_public
                               │
Public request ──▶ Next.js /photos ──▶ Postgres photos + tags (never jobs)
     │
     └─ browser fetches AVIF/WebP/OG directly from R2/CDN
```

## Public gallery

`/photos/` and `/photos/[slug]/` are server-rendered dynamically
(`export const dynamic = "force-dynamic"`). `src/lib/photo-store.ts` selects
published rows with:

```sql
where is_public = true and is_hidden = false
order by taken_on desc nulls last, created_at desc
```

This query touches `photos`, `photo_tags`, and `tags`; it never joins
`photo_jobs` and never needs the queue to be healthy. The public detail route
fetches the same list, then builds prev/next and the frame counter from it.
Missing or hidden slugs call `notFound()` and return 404.

`photos` rows store derivative object keys, not absolute URLs. The store maps
keys to URLs with `R2_PUBLIC_BASE_URL`, so a CDN hostname change does not
require rewriting rows. `src/components/photo-explorer.tsx` receives the photo
array as a prop and remains the substantial client component for the sticky
timeline, scroll-spy cursor, and themed checkbox filters. The filters cover
location, camera, lens, and tag. Location uses the public place label (or the
formatted GPS fallback); tags are joined labels. No database or R2 client is
shipped to the browser.

The gallery card image component uses `<picture>` with AVIF/WebP `srcset`, exact
dimensions and aspect ratio, an average-colour background, and an inline WebP
LQIP. Vercel's image optimizer is not in the path.

Public location is deliberate: GPS is extracted from the RAF, and
`location_label` is either admin-entered or filled once by an optional
OpenStreetMap Nominatim reverse-geocode during the metadata stage. Nominatim is
only called when GPS exists and the label is blank; it receives the coordinates
at town-level zoom and the resulting short English label is stored with the
photo. The gallery card and detail heading show the label, or formatted GPS
coordinates when there is no label, and link to OpenStreetMap when GPS exists.
The site footer carries the required OpenStreetMap attribution. The `title`
column is now an internal/admin label used for the slug and admin list; it is
not shown publicly. The caption is the visible comment(s) below the photo. The
web derivatives themselves carry no camera EXIF.

The Nominatim call respects the public service's usage policy: it is triggered
only by an upload, is limited to one request per second across Modal containers
using a PostgreSQL advisory lock, uses an identifying User-Agent, caches the
result on the photo, and can be redirected to another compatible service via
`NOMINATIM_URL`. See [Nominatim's usage policy](https://operations.osmfoundation.org/policies/nominatim/).

### Why the gallery is dynamic

The original prototype exported static HTML and images and used a build-time
manifest plus a Deploy Hook after processing. That made a new photo wait for a
rebuild. With request-time rendering, the worker's completion is the publish
event. This adds a Postgres query per gallery request, but image bytes still go
straight to the CDN and the blog remains static. The trade-off is an intentional
one for a personal photo archive.

## Data model

### `photos`

One row per uploaded photograph. Content fields include `id`, `slug`, `title`,
`caption`, `alt_text`, `revision`, `created_at`, and `updated_at`.
Device and capture fields are explicit, queryable columns:

```text
taken_on, location_label, gps_lat, gps_lon,
camera, lens, focal_length_mm, focal_length_35mm,
aperture, exposure_time_seconds, iso
```

There is no `exif jsonb`; explicit columns make filters translatable to SQL and
remove a second source of truth. Master fields are `original_*` for the RAF and
`render_*` for the rendered JPEG. `render_key` is `NOT NULL` because the admin
contract is a pair. Public derived data is stored in `width`, `height`,
`dominant_color`, `lqip`, and `derivatives` (a JSON object of keys), plus
`pipeline_version`, checksums, and the publish flags.

- `is_public` — worker-controlled; set true in the same transaction as final
  job completion, only when AVIF, WebP, and OG derivatives are present.
- `is_hidden` — admin-controlled; toggled directly without reprocessing.
- Both default false, so a photo is not visible while it is being processed.

There is no `photos.status`. If a future workflow needs drafts, an explicit
flag or state can be added separately from processing state.

### `tags` and `photo_tags`

Tags are shared, admin-created rows rather than a `text[]` column on each
photo. `tags` has `id`, a display `name` (80-character limit), and `created_at`;
a case-insensitive unique index on `lower(name)` keeps the vocabulary clean.
`photo_tags` is the many-to-many join with cascading deletes from both sides and
an index on `tag_id`.

Admin uploads send a list of tag UUIDs; confirm verifies those IDs exist and
inserts the photo, its `photo_tags` rows, and the job together. The admin page
lists known tags as checkboxes, can add a new tag inline, and has an Edit form
on each library card for title, caption, location, and tag links. Public photo
reads aggregate the joined tag names.

The site's TypeScript data access uses Drizzle's `node-postgres` driver. The
Python worker keeps explicit SQL statements for its atomic job transitions; its
queries must stay aligned with the Drizzle schema. `updated_at` is maintained by
database triggers in the custom Drizzle migration
`0001_updated_at_triggers.sql`.

### `photo_jobs`

Processing queue and retry state: `id`, `photo_id`, `photo_revision`, `status`
(`queued`, `processing`, `partial`, `completed`, `failed`, `cancelled`),
`resources` (`metadata`, `variants`, `social`), `attempts`, `max_attempts`,
`available_at`, `started_at`, `completed_at`, `error`, and timestamps. A partial
unique index enforces one active job per photo. There is no lease, worker id,
or priority column.

The photo row exists before the job: admin confirm inserts both in one
transaction. That gives the job a stable foreign key and gives the admin UI a
row to display while derivatives are pending. Photo rows are not public until
the worker sets `is_public`.

### Atomic transitions, no leases

Claiming a job is one conditional update:

```sql
update photo_jobs
set status = 'processing', attempts = attempts + 1, started_at = now(), error = null
where id = $1
  and status in ('queued', 'partial')
  and available_at <= now()
  and attempts < max_attempts
returning id, photo_id, photo_revision, resources, attempts, max_attempts;
```

`attempts` after the update is the generation. A worker finishing a stage locks
the job row and checks `status = 'processing'`, the same `attempts`, and the
same `photo_revision` before writing. If the job was reset and reclaimed by
another worker, the old worker's attempts no longer match and it exits. A
concurrent trigger and sweep may both try to claim; exactly one update wins.

A crashed worker leaves a job in `processing`. The sweep considers
`started_at < now() - interval '10 minutes'` stale and resets it to `queued`, or
fails it when attempts are exhausted. The trade-off versus leases is a longer
recovery window and redundant work by an old worker until its next guard fails;
both workers produce the same immutable derivative keys, so duplicate work is
harmless. The attempt check is what makes publication safe.

## Upload and processing

### Presigned pair upload

`/api/admin/uploads/sign` authenticates the admin cookie and validates that the
original name ends in `.RAF` and the render name ends in `.jpg`/`.jpeg`. It
generates one upload UUID and signs two private PUTs with a 15-minute
expiry under `originals/incoming/<uuid>/` and `renders/incoming/<uuid>/`. The
browser sends both files directly to R2; the files never pass through Next.js.

There is no `upload_intents` table. An unconfirmed pair is simply orphaned under
`*/incoming/`; a periodic cleanup job is a later operational add-on. Confirm is
idempotent for a retried request because `photos.original_key` is unique.

### Confirm

`/api/admin/photos` HEADs both objects, validates the pairing UUID, file
extensions, title, caption and tag selection, and location label, then inserts
the `photos` row, its `photo_tags` links, and a queued `photo_jobs` row in one
transaction. It generates a unique lowercase-hyphenated slug from the title
(or RAF filename), records `render_engine = macos-preview`, commits, then calls
the Modal trigger.

If the Modal call fails, the cron sweep is the recovery path. A retried confirm
that finds the same `original_key` returns the existing photo instead of
creating a duplicate job.

### Rendering path

The normal path is: the user converts a RAF to a high-quality JPEG using macOS
Preview (or `sips`), then uploads both files. The worker uses the JPEG as the
visual master and the RAF only for metadata. The worker image does not include
LibRaw and does not decode the RAF.

The original prototype considered automatic ImageIO rendering and LibRaw-only
rendering. Both were rejected for this pass: a hosted page cannot call macOS
ImageIO, and LibRaw's default interpretation was measurably different from
Apple's Preview rendering. The manual pair keeps the preview look while keeping
the admin a web-only app. The RAF remains available for a future re-render.

### Worker stages

`process_job` claims one job, downloads both private masters, and checkpoints
these stages:

1. `metadata` — ExifTool reads Make/Model, lens, focal lengths, aperture,
   exposure, ISO, capture date, and signed GPS. If the admin left
   `location_label` blank and GPS exists, the worker reverse-geocodes it once
   with OSM Nominatim (town-level, English). An existing label is never
   overwritten. The stage writes explicit `photos` columns, SHA-256 checksums,
   and removes `metadata` from `resources`.
2. `variants` — Pillow opens the rendered JPEG once, applies EXIF orientation,
   and encodes the four-width AVIF/WebP ladder from that decoded image. The
   public upload uses immutable keys. The stage writes keys, dimensions, and
   hash to `derivatives`.
3. `social` — builds the 1200×630 JPEG, the 24 px WebP LQIP, and the dominant
   colour; writes them to `photos`.

Each stage completion removes its resource in the same transaction as the photo
write. If an attempt fails, the worker marks the job `partial` with a short
backoff, or `failed` after `max_attempts`. The next attempt can skip completed
stages. `photos.is_public` is set only when the final stage completes and the
derivative map is complete. A failed attempt never touches the public flag.

The Modal trigger is an HTTP function that verifies `x-yogi-secret` and spawns
the job function. The per-minute Modal cron is independent of the web server
and calls the same job function for due jobs. Modal function-level automatic
retries are not used; retries are represented in `photo_jobs`.

## Admin security

The admin is part of the public Next.js app rather than a separate service. It
uses one shared `ADMIN_PASSWORD` checked in constant time; a successful login
sets an HMAC-signed, HTTP-only, SameSite=Lax cookie. Admin APIs check the cookie
on every request. The password and secret live only in the server environment.

This is appropriate for a single-owner local admin. If the admin is exposed on
the public internet, put it behind a stronger identity layer and HTTPS. R2
credentials and the Modal trigger secret stay server-side; the browser only
receives short-lived presigned PUT URLs. The bucket CORS policy must allow the
admin origin because uploads go directly from the browser to R2.

## Blog remains build-time and empty

Markdown lives in `blogs/en/` and `blogs/zh/`; `pnpm content:build` compiles it
into HTML, feeds, and a sitemap. There are no posts yet, so `/blogs/` and
`/zh/blogs/` render their empty state. Navigation chrome is content-driven:
`hasPublishedPosts` hides the header/footer blog and RSS links, homepage blog
links, 404 blog action, and sitemap blog URLs while no post is published, and
restores them automatically once one is.

When posts are published again, the bilingual build invariant still applies: a
published slug must exist in both languages, or the build fails. The language
switch is inside the blog content, never the top bar, and the site header/footer
stay English on Chinese pages.

The static sitemap intentionally lists only `/photos/`, not individual photo
detail URLs, because those now depend on runtime rows. A runtime sitemap that
queries published photos is a future improvement.

## Choices deliberately rejected

| Idea | Why it is not here |
| --- | --- |
| `upload_intents` table | Extra state for no benefit at one-admin scale; orphan unconfirmed objects are easy to sweep later. |
| `photos.status` | Worker `is_public` and admin `is_hidden` cover public visibility; a separate publish status is redundant. |
| Public query joining jobs | Slower and couples the hot path to queue state; `is_public` is a better read model. |
| Leases / worker ids | Atomic conditional updates plus an attempt generation make stale workers harmless for this workload. |
| `exif jsonb` | Device metadata needs SQL filters; explicit columns avoid duplicate truth. |
| Separate admin service | One Next app hosts auth, presign/confirm, admin UI, and public rendering without another deployment. |
| Static export / manifest / deploy hook for photos | New photos must appear without a rebuild; runtime Postgres reads handle that. |
| Automatic LibRaw render | Apple Preview's rendering was preferred; the manual JPEG pair preserves it while keeping the app web-only. |
| Per-photo locale columns | Photos have one title/caption in whatever language is entered; only the blog is bilingual. |

## Operational next steps

1. Add a runtime sitemap if individual photo indexing matters.
2. Add a stale/orphan object sweep for unconfirmed `incoming/` uploads.
3. Add admin reprocess/replace, delete, and richer metadata editing.
4. Monitor Modal failures, oldest queued job, and R2 object usage.
5. Decide the direction of the blog before publishing posts.
