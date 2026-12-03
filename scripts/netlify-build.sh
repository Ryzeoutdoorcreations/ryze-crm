#!/usr/bin/env bash
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not available to this build."
  echo "In Netlify: Site configuration > Environment variables > DATABASE_URL."
  echo "Make sure its scopes include Builds and it has a value for this deploy context (Production, Deploy previews, Branch deploys)."
  exit 1
fi

if [ -z "${DIRECT_URL:-}" ]; then
  DIRECT_URL="$(printf '%s' "$DATABASE_URL" | sed -e 's#:6543/#:5432/#' -e 's#[?&]pgbouncer=true##')"
  export DIRECT_URL
fi

# Netlify reuses cached node_modules when package.json is unchanged, which skips the postinstall
# "prisma generate"; run it every build so the client always matches the schema.
npx prisma generate
# One-time cleanup (2026-12-02): a deploy preview briefly had the Jobber migration under the folder name
# 20261202090000_jobber_migration; it failed (its tables already existed) and Prisma now refuses to deploy until
# that failed attempt is marked rolled back. Harmless once done: it errors and is ignored on later builds.
npx prisma migrate resolve --rolled-back 20261202090000_jobber_migration >/dev/null 2>&1 || true
npx prisma migrate deploy
npx prisma db seed
npm run build
