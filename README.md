# Digital Heroes — Web-to-Print Platform

A transactional web-to-print platform for a print house with six divisions:
**Labels & Stickers, Race & Event Numbers, MTB Boards, Stamps, Trophies and
Laser-Cut Work.**

Customers configure a product, see an instant price, design in the browser,
approve a proof, pay and reorder. Staff move each job through a pipeline from
quote to completed, and generate print-ready PDF/PNG files on the server.

| | |
|---|---|
| **Live site** | _Add your deployed URL here after deploying (see [Deployment](#deployment))_ |
| **Customer test login** | `customer@digitalheroes.test` / `customer-password-123` |
| **Admin test login** | `admin@digitalheroes.test` / `admin-password-123` |

> These credentials come from the seed. Change or remove them before real use.

---

## Contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Quick start](#quick-start)
4. [Environment variables](#environment-variables)
5. [Database & migrations](#database--migrations)
6. [Project structure](#project-structure)
7. [How it works](#how-it-works)
8. [API overview](#api-overview)
9. [Scripts](#scripts)
10. [Testing](#testing)
11. [Deployment](#deployment)
12. [Known limitations](#known-limitations)
13. [Further documentation](#further-documentation)

---

## Features

### Customer panel
- **Sign up / log in** with email and password (JWT in an HTTP-only cookie), with
  email verification and password reset over SMTP.
- **Product configurator** with live pricing: size, material and other options,
  quantity, volume discounts and VAT. Prices are computed on the server only.
- **Designer** for text artwork, constrained to each template's print area. The
  server re-validates the design on save, so the browser can't bypass the limits.
- **Uploads** of PDF, SVG, AI and PNG. File type is checked by magic bytes, and
  `.ai` files are flagged for a manual check.
- **Proofs** with versioning. A customer can approve or request changes, and
  approving a superseded version is refused.
- **Checkout** with Razorpay, Stripe (test mode) or a built-in mock gateway, so
  everything works without keys.
- **Plans** (`/pricing`): everyone orders per order; an optional subscription adds
  a discount and other extras (demo values).
- **Dashboard** with order history, order detail with proof panel, and one-click
  **reorder**.

### Admin panel
- **Production console**: searchable job list with filters (status, customer,
  product, date), and status advance along the pipeline
  `ORDER → ARTWORK → PROOF → PRODUCTION → COMPLETED`.
- **File generation and download**: high-resolution PDF and PNG per order, and
  one file per row for **CSV variable-data** jobs. Downloads are admin-only.
- **User management** (`/admin/users`): search, change role, activate or
  deactivate. Deactivated users are locked out immediately, and an admin can't
  lock themselves out.
- **Reports**: total and paid orders, revenue, status counts, throughput by
  product family. **Xero CSV export** for accounting.

### Rules the system enforces
- Production files unlock **only after the customer approves a proof**.
- Authorization is checked **on the server** for every protected route.
- Orders store an **immutable pricing snapshot**, so later price changes never
  alter past orders.
- Generated files are named `OrderID_ProductType_Date_Output`.

---

## Tech stack

| Area | Choice |
|---|---|
| App | Next.js 15 (App Router), React 19, Tailwind CSS 3, TypeScript |
| Database | PostgreSQL via Prisma (works with Supabase; only `DATABASE_URL` changes) |
| Auth | `jose` JWT, `bcryptjs`, role guards in `src/server/auth/guard.ts` |
| Print engine | `pdf-lib` (PDF), `sharp` (PNG), CSV merge with placeholder fitting |
| Payments | Razorpay or Stripe, with a mock gateway fallback |
| Storage | Local disk (dev) or S3-compatible (AWS S3 / Supabase Storage) |
| Validation | Zod on every API input |
| Tests | Vitest |

---

## Quick start

**Requirements:** Node.js 20+, a PostgreSQL database (a free Supabase project is fine).

```bash
# 1. Install dependencies (also runs `prisma generate`)
npm install

# 2. Configure the environment
cp .env.example .env        # then edit .env (at minimum DATABASE_URL and JWT_SECRET)

# 3. Create the tables and seed demo data
npx prisma migrate deploy   # or: npm run db:push
npm run db:seed             # divisions, products, templates, the two test users
npm run db:seed-orders      # optional: 10 demo orders for each test user

# 4. Run
npm run dev                 # http://localhost:3000
```

Then sign in with one of the test accounts above. Admins land on `/admin`,
customers on `/dashboard`.

---

## Environment variables

Copy `.env.example` to `.env`. **Never commit `.env`.**

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | yes | Signing key for sessions (16+ chars, use a long random value) |
| `JWT_ISSUER` | no | JWT issuer, default `digital-heroes` |
| `NEXT_PUBLIC_APP_URL` | yes in prod | Public base URL |
| `STORAGE_DRIVER` | no | `local` (default) or `s3`. **Use `s3` on Vercel.** |
| `STORAGE_LOCAL_DIR` | no | Folder for the local driver, default `storage` |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | with `s3` | Bucket and credentials (keep the bucket private) |
| `S3_ENDPOINT`, `S3_REGION` | with `s3` | Endpoint for Supabase/R2/MinIO; region |
| `PAYMENT_PROVIDER` | no | `auto` (default), `razorpay`, `stripe` or `mock` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | no | Non-INR orders need Razorpay International Payments |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | no | Leave blank to use the mock gateway |
| `SMTP_*`, `MAIL_FROM` | yes in prod | Verification, password reset and notification email; blank `SMTP_HOST` means no email is sent and verification is not enforced |
| `VAT_RATE` | no | Default `0.20` (a demo value, confirm with the business) |
| `WORKER_SHARED_SECRET` | no | Only for the optional standalone worker |

---

## Database & migrations

The schema is in [`prisma/schema.prisma`](prisma/schema.prisma) and documented in
[`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md).

| Situation | Command |
|---|---|
| Fresh database | `npx prisma migrate deploy` |
| Tables already created with `db:push` | `npx prisma migrate resolve --applied 20260101000000_init`, then `npx prisma migrate deploy` |
| Throwaway/local database | `npm run db:push` |
| Wipe everything and start over | `npm run db:reset` (**destroys all data**) |

Migrations live in `prisma/migrations/`. After changing the schema, create a new
one with `npm run db:migrate -- --name <what_changed>`.

Seeds are safe to re-run: `db:seed` refreshes products in place when orders
already reference them, and `db:seed-orders` only tops each test user up to 10
orders.

---

## Project structure

```
prisma/
  schema.prisma          data model
  migrations/            SQL migrations
  seed.ts                divisions, products, templates, test users
  seed-orders.ts         demo orders for the test users
src/
  app/                   pages and API routes (Next.js App Router)
    api/                 JSON API: auth, admin, orders, checkout, files, ...
    admin/               production console and user management
    dashboard/           customer dashboard and order detail
    design/ products/ checkout/ ...
  components/            UI (Configurator, Designer, ProofPanel, AdminConsole, UsersAdmin)
  lib/                   db client, API helpers (ok/fail/handler), formatting
  server/                server-only business logic
    auth/                JWT, password hashing, role guards
    pricing/             pure pricing engine + DB loader
    orders/              order service and status state machine
    proofs/              proof versions and approval gate
    production/          print-area checks, fitting, CSV, rendering, file naming
    payments/            Razorpay, Stripe + mock gateway
    storage/             local and S3 drivers
    accounting/          Xero export mapping
tests/                   Vitest unit tests
worker/                  optional standalone production worker
docs/                    design, traceability, deployment and test notes
```

Conventions: every API route is wrapped in `handler()` and returns
`{ ok: true, data }` or `{ ok: false, error }`. Inputs are validated with Zod,
and protected routes call `requireUser()`, `requireAdmin()` or
`requireOrderOwner()` first.

---

## How it works

**Order lifecycle**

```
configure ─▶ quote ─▶ checkout ─▶ ORDER ─▶ ARTWORK ─▶ PROOF ─▶ PRODUCTION ─▶ COMPLETED
                         │          (paid)    (design)  (approve)  (files)
                         └─ pricing recomputed on the server; snapshot stored
```

**Proof gate.** Each proof is a numbered version holding a snapshot of the
design. The customer approves a specific version. Only then can an admin
generate print files, and the files come from the approved snapshot.

**Print engine.** Generation renders a high-resolution PDF and PNG from the
approved design. With a CSV, it validates the columns, fits each row's text into
its placeholder and writes one file per row. Re-submitting the same job is
idempotent.

**Access control.** `requireUser()` re-reads the user's role and active flag from
the database on each protected request, so demotions and deactivations take
effect immediately instead of when the token expires. Print files are served only
by `/api/files/<key>`, which allows admins only.

---

## API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `login`, `logout`, `verify`, `resend-verification`, `forgot-password`, `reset-password`; `GET /api/auth/me` |
| Catalogue | `GET /api/products`, `/api/products/[slug]`, `/api/divisions` |
| Pricing | `POST /api/pricing/quote` |
| Designs & uploads | `POST /api/designs`, `POST /api/uploads` |
| Checkout | `POST /api/checkout`, `/api/checkout/confirm`, `/api/stripe/webhook`, `/api/razorpay/verify`, `/api/razorpay/webhook` |
| Plans | `POST /api/subscription/subscribe`, `verify`, `cancel`; `DELETE /api/designs/[id]` |
| Orders | `GET /api/orders`, `/api/orders/[id]`, `POST /api/reorder` |
| Proofs | `POST /api/orders/[id]/proofs`, `.../[version]/approve`, `.../[version]/request-changes` |
| Files | `GET /api/files/[...key]` (authorized) |
| Admin | `GET /api/admin/orders`, `/reports`, `/users`; `PATCH /api/admin/users/[id]`; `POST /api/admin/orders/[id]/status`, `/api/admin/production/[id]/generate`; `GET /api/admin/export/xero` |

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` / `npm start` | Production build and run |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (no database needed) |
| `npm run db:migrate` | Create/apply a migration in development |
| `npm run db:push` | Push the schema without a migration |
| `npm run db:seed` | Seed divisions, products, templates, test users |
| `npm run db:seed-orders` | Add demo orders (10 per test user) |
| `npm run db:reset` | Reset the database (destructive) |
| `npm run worker` | Run the standalone production worker |

---

## Testing

```bash
npm test            # unit tests: pricing, print area, fitting, CSV, naming,
                    # state machine, upload validation, Xero mapping
npm run typecheck
npm run lint
```

The unit tests cover the pure business logic and need no database. The API flows
(signup, quote, design, checkout, proofs, file generation and download, CSV
merge, reorder, user management, access control) were also exercised against a
running app and a real database; the results and what is still unchecked (browser
UI and phone layouts) are in [`docs/TESTING.md`](docs/TESTING.md).

---

## Deployment

The app is built for **Vercel** (app) + **Supabase** (Postgres and storage), with
an optional **Railway** worker.

1. Create a Supabase project and note the connection string and Storage S3
   credentials. Create a **private** bucket.
2. Apply the schema: `npx prisma migrate deploy`, then `npm run db:seed`.
3. Import the repo into Vercel and set the environment variables above.
   **Set `STORAGE_DRIVER=s3`**: Vercel's filesystem is not persistent, so the
   local driver would lose generated files.
4. For real payments, add the Stripe keys and a webhook pointing at
   `https://<your-app>/api/stripe/webhook`. For Razorpay, add the keys and a
   webhook pointing at `https://<your-app>/api/razorpay/webhook` with the events
   `payment.captured`, `order.paid` and `payment.failed`.
5. Put the live URL in the table at the top of this file.

Full steps are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

**Before going live:** change or delete the seeded test accounts, set a strong
`JWT_SECRET`, and rotate any credentials that were ever shared or committed.

---

## Known limitations

- **One production job per order.** Generating files from a second, different CSV
  on the same order returns the first job's files (flagged `reused: true`).
  Supporting several CSVs per order needs a schema change.
- **`.ai` files** are accepted and flagged for manual review, not rendered.
- **Demo pricing, VAT rate and seed data** are placeholders that need business
  confirmation (see assumptions A1 and A2).
- Refund policy, email templates and Xero account codes are deliberately not
  invented; they need business input.
- The seeded demo orders have no proofs or generated files attached.

---
