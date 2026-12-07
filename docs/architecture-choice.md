# Recommended Architecture for the AI-Powered Support Inbox

## Recommendation

Use a **TypeScript modular monolith with a separate background worker**, backed by **PostgreSQL** and designed for multi-tenant SaaS from the start.

Keep the web application and worker in one codebase, with one primary database. Run slow or failure-prone tasks—such as AI processing and email delivery—as background jobs, so they don’t block ticket intake.

This architecture fits the project’s expected early scale and requirements: a small support team, asynchronous AI processing, reliable ticket persistence, activity history, and tenant isolation (`project overview`, [functional requirements](</home/norck/Documents/AI-Powered Support Inbox (SaaS-style tool)/docs/functional-requirements-ai-support-inbox.md), [non-functional requirements](</home/norck/Documents/AI-Powered Support Inbox (SaaS-style tool)/docs/non-functional-requirements-ai-support-inbox.md)).

## Suggested Technology Stack

- **Web application:** Next.js App Router with TypeScript, server-rendered dashboard pages, and server actions or route handlers.
- **Database:** Managed PostgreSQL.
- **ORM:** Drizzle for explicit SQL and control over transactions, indexes, and tenant-aware constraints. Prisma is also a reasonable choice if developer familiarity and rapid scaffolding are priorities.
- **Validation:** Shared Zod schemas for public form input and AI output.
- **Authentication:** Auth.js with PostgreSQL-backed sessions. Enforce authorization and team membership on the server.
- **Background jobs:** A separate TypeScript worker using a PostgreSQL-backed queue such as pg-boss. Use an outbox record saved with the ticket so a process failure cannot leave a ticket without its AI job.
- **External services:** Wrap the LLM and email providers behind small interfaces, making it easier to replace providers without rewriting ticket workflows.

## Ticket Processing Flow

1. **Accept the ticket.** Validate the public form, apply rate limits and duplicate-submission protection, and save the ticket with status `new`.
2. **Record work to do.** In the same database transaction, save an outbox event for AI processing. Return a ticket reference without waiting for the model.
3. **Process asynchronously.** The worker claims the job, calls the LLM, validates the complete structured response, and saves it only if valid. After bounded retries, mark the ticket for manual triage rather than losing it.
4. **Notify separately.** If the validated result is high priority, enqueue a notification. Notification retries should not block ticket creation or AI processing.
5. **Require agent approval.** An agent edits and explicitly approves a reply before it is sent. Track pending, sent, and failed delivery states; use provider idempotency where available to reduce duplicate emails.
6. **Keep an activity history.** Record status changes, overrides, AI outcomes, and replies in an append-only activity log.

## Data Model and Tenant Isolation

Use relational tables for:

- Tenants
- Users and memberships
- Tickets
- AI runs
- Replies
- Activity events
- Outbox events and jobs

Every tenant-owned record should include a required `tenant_id`. Scope server-side queries to the authenticated user’s tenant, and use composite constraints where helpful to prevent cross-tenant references. Add automated tests that attempt to read and modify another tenant’s tickets.

Keep AI output separate from agent overrides, and preserve the original AI draft when an agent edits it. Store validated fields in typed columns; use JSONB only for flexible provider metadata that does not need to be modeled relationally.

## Why This Architecture

- **Modular monolith instead of microservices:** The product is early, and its workflows are closely related. A monolith makes ticket creation, audit logging, and tenant checks easier to reason about without the deployment and operational overhead of multiple services.
- **Background worker instead of synchronous AI calls:** Model and email calls can be slow or unavailable. A worker keeps the public form responsive, supports bounded retries, and can scale independently.
- **PostgreSQL as the source of truth:** Tickets, status transitions, overrides, and activity history are relational data that benefit from durable, consistent updates. A database-backed queue avoids introducing Redis before there is a demonstrated need.
- **Tenant boundaries from the beginning:** Adding tenant ownership and isolation to the data model early is safer than retrofitting them later.

## What Not to Add Yet

Do not start with Kubernetes, a separate AI microservice, or a vector database. They are unnecessary for the described v1. Revisit them only if measured load or product scope justifies the added complexity.

## Suggested Build Sequence

1. Establish the tenant-aware schema, authentication, and server-side authorization.
2. Implement public intake, validation, rate limiting, idempotency, and durable ticket creation.
3. Add the outbox and worker flow, AI output validation, retries, and manual-triage state.
4. Build the dashboard, filters, status workflow, overrides, and activity log.
5. Add reviewed email replies and high-priority notifications.
6. Test tenant isolation, accessibility, and failure handling.

## Decisions to Resolve During Implementation

The requirements leave some product decisions open, including the language for French summaries and drafts, notification caps, and data retention. These decisions can be made during implementation without changing the recommended architecture.
