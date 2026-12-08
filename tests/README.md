# Tests

Run the automated suite with `npm test`.

- Unit tests cover authentication and tenant authorization boundaries.
- PGlite integration tests apply the Drizzle PostgreSQL migrations and verify
  tenant-scoped reads and cross-tenant foreign-key protection.

Database integration tests are self-contained and do not require Docker or a
network PostgreSQL instance.
