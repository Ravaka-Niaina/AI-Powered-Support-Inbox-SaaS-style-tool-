# Tickets Feature

Core ticket lifecycle: submission, retrieval, status changes, and ticket
specific UI. Keep ticket rules in `domain/` and workflows in `application/`.

The agent dashboard uses `application/manage-tickets.ts` for tenant-scoped,
filtered listing, paginated results, status changes, and separate category and
priority overrides. Each successful change appends its own activity event in
the same database transaction.
