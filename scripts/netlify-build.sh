#!/usr/bin/env bash
# Netlify build. DATABASE_URL may be Supabase's transaction pooler (port 6543, ?pgbouncer=true),
# which can't run migrations, so derive the session-pooler address (port 5432) for them.
set -euo pipefail
if [ -z "${DIRECT_URL:-}" ]; then
  DIRECT_URL="$(printf '%s' "$DATABASE_URL" | sed -e 's#:6543/#:5432/#' -e 's#[?&]pgbouncer=true##')"
  export DIRECT_URL
fi
npx prisma migrate deploy
npx prisma db seed
npm run build
