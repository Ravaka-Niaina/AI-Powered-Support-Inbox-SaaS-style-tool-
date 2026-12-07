# AI-Powered Support Inbox: Architecture Plan

## Problem and proposed approach

Build the support inbox as a **TypeScript modular monolith** with a separate TypeScript background worker and PostgreSQL as the source of truth. Design it as a multi-tenant SaaS from the beginning. Keep the web application and worker in one codebase initially; separate asynchronous work so AI and email provider latency or outages cannot block ticket intake.

The application should prioritize durable ticket creation, server-enforced tenant isolation, human review before sending replies, and visible recovery paths when external services fail.

## Proposed architecture

- **Web application:** Next.js App Router with TypeScript, server-rendered agent dashboard, and server-side actions or route handlers.
- **Database:** Managed PostgreSQL.
- **Data access:** Drizzle ORM for explicit queries, transactions, indexes, and constraints. Prisma is an acceptable alternative if team familiarity or scaffolding speed is more important.
- **Validation:** Shared Zod schemas for public form inputs and complete AI output validation.
- **Authentication:** Auth.js with PostgreSQL-backed sessions; enforce membership and authorization on the server for every protected operation.
- **Asynchronous work:** A separate TypeScript worker using a PostgreSQL-backed queue such as pg-boss. Write an outbox event in the same transaction as ticket creation so a persisted ticket cannot silently miss its AI job.
- **External integrations:** Keep LLM and email integrations behind small provider interfaces. Queue AI processing, email replies, and high-priority notifications with bounded retries and observable outcomes.

## Core flow

1. Validate and rate-limit public intake; use idempotency protection against duplicate submissions.
2. In one database transaction, create the ticket and its AI-processing outbox event. Return a reference without waiting for AI.
3. Process AI asynchronously. Validate the entire structured response before saving it; after bounded retries, expose a manual-triage state rather than losing the ticket.
4. Queue high-priority notifications independently so notification failures do not block ticket handling.
5. Require an explicit agent action to send a reply. Track delivery state and preserve the original AI draft separately from the agent-edited reply.
6. Record ticket creation, AI outcomes, overrides, draft edits, status changes, reply sends, and notification attempts in an append-only activity log.

## Data and tenant isolation

- Use relational tables for tenants, users, memberships, tickets, AI runs, replies, activity events, and outbox/job records.
- Include a required `tenant_id` on tenant-owned records and scope every server-side query by the authenticated user's tenant.
- Use composite constraints where useful to prevent relationships across tenants; verify isolation with automated tests attempting cross-tenant reads and writes.
- Keep AI-generated values distinct from agent overrides, and retain the original generated draft.
- Store validated, queryable values in typed columns; use JSONB only for genuinely variable provider metadata.

## Implementation todos

1. Establish tenant-aware schema, authentication, and server-side authorization.
2. Implement public intake, shared validation, rate limiting, idempotency, and durable ticket creation.
3. Add outbox-backed worker processing, AI schema validation, bounded retries, and manual-triage behavior.
4. Build the dashboard, filters, status workflow, overrides, and append-only activity log.
5. Add agent-approved email replies and high-priority notifications with delivery state and retry handling.
6. Verify tenant isolation, failure handling, accessibility, and performance against the stated requirements.

## Decisions and considerations

- **Modular monolith, not microservices:** Early requirements and expected scale do not justify distributed services. Keep modules separated in code and extract services only if operational or scaling evidence supports it.
- **Separate worker:** AI and email are slow, unreliable external calls. Background jobs keep intake responsive and permit controlled concurrency and retries.
- **PostgreSQL-backed queue initially:** Avoid adding Redis until measured workload or queue requirements justify another datastore.
- **Multi-tenant from the start:** Tenant ownership and query isolation are costly and risky to retrofit later.
- **Do not start with Kubernetes, a standalone AI microservice, or a vector database:** None is required by the current v1 use cases.
- **Product decisions still to resolve during implementation:** French summary/reply language, notification volume cap, rate-limit behavior if its store is unavailable, tenant retention defaults, and hosting/data-residency requirements.
- **No repository files are changed by this plan.**
