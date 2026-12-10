# Ticket API

- `GET /api/tickets` returns a tenant-authorized, searchable, filterable,
  priority-sorted page of tickets with the latest AI triage result.
- `PATCH /api/tickets/:ticketId` updates status and/or category/priority
  overrides after validating workspace membership. The ticket update and
  append-only activity events are committed together.
- `GET /api/tickets/activity` returns the latest tenant activity events, or
  events for one ticket when `ticketId` is supplied.
- `POST /api/tickets` remains the unauthenticated public-intake endpoint.

Ticket query and mutation rules live in the ticket application feature, while
route handlers enforce authentication, tenant authorization, and HTTP errors.
