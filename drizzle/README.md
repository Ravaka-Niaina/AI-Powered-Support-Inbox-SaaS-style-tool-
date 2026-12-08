# Drizzle Migrations

Generate reviewable PostgreSQL migrations from `src/server/db/schema.ts` with
`npm run db:generate`, then apply them with `npm run db:migrate`. Set
`DATABASE_URL` before either command. Keep generated migrations checked in and
deploy them before application code that depends on a schema change.
