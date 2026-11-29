# Ryze CRM

This is Ryze Outdoor Creations' own CRM, built to replace Jobber. Ryze owns the code and the data.

## Stack
- Next.js 15 (App Router, TypeScript, Tailwind)
- PostgreSQL through Prisma. Supabase hosts it in production, but any Postgres works.
- Netlify hosting

## Run locally
```bash
npm install
cp .env.example .env            # set DATABASE_URL and AUTH_SECRET
npx prisma migrate deploy
SEED_OWNER_EMAIL=you@ryze.com SEED_OWNER_PASSWORD='…' npm run seed
JOBBER_EXPORT_DIR=/path/to/jobber-export npm run import:jobber
npm run dev
```

## What's here so far
**Data model** (`prisma/schema.prisma`) covers:
- users, roles and permissions, and the audit log
- customers and properties
- lead sources, the sales and production pipelines, opportunities, activities and appointments
- the price book, plus quotes with options A/B/C and line items
- jobs, visits and crew
- invoices and payments

**Roles** (`src/lib/permissions.ts`) are the defaults from the requirements: Owner, GM, Sales Manager, Sales Rep, Appointment Setter, Office, Production Manager and Installer. Access is defined per module and per action: view, create, edit, approve, delete and export.

**Sales stages** follow requirements module 03, and Rehash is its own stage. **Production stages** follow module 08.

**Jobber import** (`scripts/import-jobber.ts`) can be re-run safely. It:
- flags test records,
- tags possible duplicates for review (it never merges them automatically),
- normalizes states,
- marks "paid with a balance" invoices as partial,
- builds one sales opportunity per customer from their quote history.

**Screens:**
- Sign-in
- Dashboard: sold revenue, close rate, average ticket, pipeline, collected, AR and backlog
- Customer search and duplicate filter
- Customer profile: properties, opportunities, quotes, jobs, invoices and notes
- Drag-and-drop sales pipeline, which logs stage changes and asks for a lost reason

## Hosting regions

The database (Supabase) is in US West (Oregon, us-west-2). Netlify's Functions region is set to
US West (Oregon, `pdx`) under Cloud compute > Functions > Region, so pages and the database sit side
by side. Changing that setting only takes effect on the next deploy.

## Leads webhook and automations

- `POST /api/public/leads` takes leads from the website, Meta and Google LSA (e.g. through Zapier). Send the key in the
  `x-ryze-key` header (or `?key=`). The key is the Netlify environment variable `LEAD_WEBHOOK_SECRET`.
- Automations (Settings > Automations) run hourly from `netlify/functions/run-automations.mts`, and also when someone
  opens the Leads or Sales pipeline page (at most every 10 minutes).

## Team messages

Messages (`/messages`) is Ryze's built-in team chat, replacing Slack: team channels, private channels, direct messages,
photos and GIFs. New messages show up every few seconds. Phones, iPads and computers can get notifications through
Web Push. On iPhone and iPad these only work once RyzeOS is added to the Home Screen.

- Field Crew see only direct messages and channels they're added to. Managers can change this on the Messages screen
  (setting `messages.fieldCrew`).
- Notification keys are created automatically and stored in the database. To use your own, set `VAPID_PUBLIC_KEY` and
  `VAPID_PRIVATE_KEY`.
- GIF search uses GIPHY: set `GIPHY_API_KEY` (a free key from developers.giphy.com, platform Web, type API).
