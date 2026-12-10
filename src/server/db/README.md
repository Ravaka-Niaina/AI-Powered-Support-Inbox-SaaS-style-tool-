# Database

PostgreSQL is accessed through Drizzle. Set `DATABASE_URL`, then run
`npm run db:generate` to create a migration from `src/server/db/schema.ts` and
`npm run db:migrate` to apply the checked-in migrations.

The schema includes Auth.js users, accounts, and sessions; tenants and
administrator/agent memberships; and tenant-owned tickets, AI runs, replies,
activity events, and outbox events. Child records reference
`(tenant_id, ticket_id)` together, and agent-authored records reference
`(tenant_id, user_id)` through memberships.
These composite constraints make cross-tenant references invalid even if an
application query is incorrect. They complement, but do not replace,
server-side membership checks and tenant-scoped queries.

Database roles used by the app should not be allowed to bypass application
authorization. Do not query tenant-owned tables without an authenticated
tenant context.
