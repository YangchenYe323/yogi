# Yogi

Yogi is the name of [the hamster I'm living with](https://www.eikasia.me/photos/yogi-trying-to-escape/)

My personal website: a dynamic photograph gallery backed by PostgreSQL and Cloudflare R2, and a build-time bilingual blog. New photographs appear after the Modal worker processes them, with no site rebuild or redeploy.

## Requirements

- Node.js 24+ and pnpm
- PostgreSQL (Neon)
- Cloudflare R2: one private bucket for originals and one public bucket for derivatives
- Modal, for the photo worker

## Quick start

From a checkout of this repository:

```bash
pnpm install
cp .env.example .env.local
# Fill in the values described in .env.example
pnpm db:migrate
pnpm dev
```

Open <http://localhost:3000>. The admin page is at `/admin`; sign in with `ADMIN_PASSWORD`.

For browser uploads, the private R2 bucket needs CORS rules allowing `PUT`, `GET`, and `HEAD` from the admin origin.

## Environment

`.env.example` documents the variables. The site needs:

- `DATABASE_URL` and, for migrations, `DIRECT_URL`
- `CLOUDFLARE_ACCOUNT_ID` and the `R2_*` bucket, credential, and public URL values
- `ADMIN_PASSWORD` and `SESSION_SECRET`
- `MODAL_TRIGGER_URL` and `MODAL_TRIGGER_SECRET`
- `NEXT_PUBLIC_SITE_URL`

## Photo worker

The worker is a separate repository: [yogi-app](https://github.com/YangchenYe323/yogi-app). Follow its README to create the Modal secret and deploy it. Put the resulting trigger URL and the shared `MODAL_TRIGGER_SECRET` into `.env.local`.

## Database

The schema is defined in `src/db/schema.ts`; migrations live in `drizzle/`.

```bash
pnpm db:generate --name my_change
pnpm db:migrate
```

## Deploy

Import this repository in Vercel and set the production environment variables there, including `DIRECT_URL` and `RUN_DB_MIGRATIONS=true`. Vercel's Git integration builds and deploys on pushes to `main`; no CLI deploy is needed.

Vercel has no pre-deploy hook, so the production build runs pending Drizzle migrations before `next build`. Preview builds skip migrations.

Design notes are in [docs/architecture.md](docs/architecture.md). Photographs are licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
