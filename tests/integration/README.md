# Integration Tests

PGlite runs the checked-in migrations and exercises tenant constraints in
PostgreSQL-compatible storage. Tests cover tenant-scoped reads and rejected
cross-tenant ticket, reply, AI-run, activity, and outbox relationships.
