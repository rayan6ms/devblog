# DevBlog (TanStack Start + Bun + Go 1.27)

Personal software engineering blog, multi-locale publishing platform (7 locales), and interactive browser playground — powered by **TanStack Start v1** running on **Bun** and a **Go 1.27** PostgreSQL API.

## Architecture

- **`apps/api/` — Go 1.27 backend**
  - `chi/v5` + `huma/v2` (OpenAPI 3.1 + strict request/response validation)
  - `pgx/v5` against PostgreSQL (100% compatible with the existing DevBlog schema and Node `scrypt` password hashes)
  - Cookie sessions (`devblog_session`, `HttpOnly`, HMAC-SHA256) + GitHub/Google OAuth2
  - Dual media storage adapter: works out-of-the-box with Vercel Blob (`BLOB_READ_WRITE_TOKEN`) and switches cleanly to S3 / Cloudflare R2 via `S3_*` env vars
  - `singleflight` TTL read cache with tag invalidation, Goldmark + Chroma RSS 2.0 (`/feed.xml`), multi-locale `/sitemap.xml`, and native `publish` CLI subcommand
- **`apps/web/` — TanStack Start v1.0 on Bun 1.5 (Nitro `bun` preset + Vite 8)**
  - **TanStack Start v1.0** + **TanStack Router v1** (SSR, selective `ssr: false` for `/playground`, server functions, file-based routing, typed search params)
  - **TanStack Query v5** + `@tanstack/react-router-ssr-query` + `@hey-api/openapi-ts` generated SDK from Go OpenAPI 3.1
  - **TanStack Form v1** (with Zod v4 validation)
  - **TanStack Table v9** (tree-shakable sortable/filterable admin role table)
  - **TanStack Hotkeys v1.1** (`Mod+K` search, lightbox image gallery shortcuts)
  - **TanStack Pacer** (debounced search suggestions & reading-progress autosave)
  - **TanStack Store** (client UI state) + unified **TanStack Devtools** panel
  - **React 19.3**, **Tailwind CSS 4.3**, **Satori + Resvg** OG/Twitter image routes, **Phaser 4**, **Three.js / React Three Fiber 9.8**, **Oxc (`oxlint` / `oxfmt`)**

## Quick Start

```bash
cp .env.example .env
bun install
bun run dev
```

- Web (TanStack Start + Bun): `http://localhost:3000`
- Go API + OpenAPI docs: `http://localhost:8080/docs`

## Common Commands

```bash
bun run dev          # Run Go API + TanStack Start dev server together
bun run build        # Build Go binary + Nitro Bun SSR production bundle
bun run codegen:api  # Export OpenAPI 3.1 from Go and regenerate TS SDK + Query hooks
bun run check        # Run ohmygo gate (audit, fmt, vet, lint, race tests, vuln) + oxlint + tsc
bun run publish:post -- --dry-run drafts/<slug>
```

## Vercel Deployment (Vercel Services)

Root [`vercel.json`](./vercel.json) configures both services in a single Vercel project:

- **`web`** (`apps/web`): TanStack Start + Nitro targeting Vercel's `bun1.x` runtime
- **`api`** (`apps/api`): Native Go service (`cmd/api/main.go`) receiving `/api/*`, `/feed.xml`, `/sitemap.xml`, and `/healthz`

If upgrading an existing Vercel project previously set to the Next.js preset, set **Settings → Build & Development Settings → Framework Preset** to **Other** (and clear any custom Build/Install/Output overrides) so Vercel uses `vercel.json` Services. Existing `DATABASE_URL` / `POSTGRES_URL`, `AUTH_*`, `BLOB_READ_WRITE_TOKEN`, and `SITE_URL` env vars work as-is.

## Container Deployment

```bash
podman compose up --build
# or
docker compose up --build
```
